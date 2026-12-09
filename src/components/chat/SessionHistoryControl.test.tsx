// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SessionHistoryControl } from "./SessionHistoryControl";

const labels = {
  title: "Save chat history",
  description: "Save new room changes after this session.",
  enabled: "Saved",
  disabled: "Session only",
  existingHistoryUnchanged: "Existing saved history is unchanged.",
  deleteSavedHistory: "Delete saved history",
  confirmDeleteSavedHistory: "Delete all saved chat history?",
  cancel: "Cancel",
  confirm: "Delete",
  exportAccountHistory: "Export account history",
  exportAccountHistorySignInRequired: "Sign in to export account history.",
  exportingAccountHistory: "Exporting account history…",
  accountHistoryExported: "Account history exported",
  accountHistoryExportFailed: "Could not export account history",
};

function renderControl(
  props: Partial<React.ComponentProps<typeof SessionHistoryControl>> = {},
) {
  const onEnabledChange = vi.fn();
  const onDeleteSavedHistory = vi.fn();
  const result = render(
    <SessionHistoryControl
      enabled
      labels={labels}
      onDeleteSavedHistory={onDeleteSavedHistory}
      onEnabledChange={onEnabledChange}
      signedIn
      {...props}
    />,
  );
  return { ...result, onDeleteSavedHistory, onEnabledChange };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("SessionHistoryControl", () => {
  it("exposes its controlled state and complete accessible description", () => {
    const { container } = render(
      <SessionHistoryControl
        enabled
        labels={labels}
        onDeleteSavedHistory={vi.fn()}
        onEnabledChange={vi.fn()}
        signedIn
      />,
    );

    const control = container.querySelector(
      '[data-chat-session-history="control"]',
    );
    const toggle = screen.getByRole("switch", { name: labels.title });
    const describedBy = toggle.getAttribute("aria-describedby")?.split(" ");

    expect(control).toBeTruthy();
    expect(toggle.getAttribute("data-chat-session-history")).toBe("switch");
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(describedBy).toHaveLength(3);
    expect(
      describedBy?.map((id) => document.getElementById(id)?.textContent),
    ).toEqual([
      labels.description,
      labels.existingHistoryUnchanged,
      labels.enabled,
    ]);
    expect(screen.getByText(labels.enabled).getAttribute("aria-live")).toBe(
      "polite",
    );
  });

  it("requests the opposite state without owning persistence", () => {
    const onEnabledChange = vi.fn();
    const { rerender } = render(
      <SessionHistoryControl
        enabled={false}
        labels={labels}
        onDeleteSavedHistory={vi.fn()}
        onEnabledChange={onEnabledChange}
        signedIn
      />,
    );

    const toggle = screen.getByRole("switch", { name: labels.title });
    fireEvent.click(toggle);
    expect(onEnabledChange).toHaveBeenCalledWith(true);
    expect(toggle.getAttribute("aria-checked")).toBe("false");

    rerender(
      <SessionHistoryControl
        enabled
        labels={labels}
        onDeleteSavedHistory={vi.fn()}
        onEnabledChange={onEnabledChange}
        signedIn
      />,
    );
    fireEvent.click(screen.getByRole("switch", { name: labels.title }));
    expect(onEnabledChange).toHaveBeenLastCalledWith(false);
  });

  it("prevents changes while disabled", () => {
    const onEnabledChange = vi.fn();
    render(
      <SessionHistoryControl
        disabled
        enabled={false}
        labels={labels}
        onDeleteSavedHistory={vi.fn()}
        onEnabledChange={onEnabledChange}
        signedIn
      />,
    );

    const toggle = screen.getByRole("switch", { name: labels.title });
    expect(toggle).toHaveProperty("disabled", true);
    fireEvent.click(toggle);
    expect(onEnabledChange).not.toHaveBeenCalled();
    expect(screen.getByText(labels.disabled)).toBeTruthy();
  });

  it("requires explicit confirmation before deleting saved history", () => {
    const { onDeleteSavedHistory } = renderControl();

    fireEvent.click(
      screen.getByRole("button", { name: labels.deleteSavedHistory }),
    );
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain(labels.confirmDeleteSavedHistory);
    expect(onDeleteSavedHistory).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: labels.cancel }),
    );

    fireEvent.click(screen.getByRole("button", { name: labels.confirm }));
    expect(onDeleteSavedHistory).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it.each(["cancel", "Escape"])(
    "restores the delete trigger after %s",
    (dismissal) => {
      const { onDeleteSavedHistory } = renderControl();
      const trigger = screen.getByRole("button", {
        name: labels.deleteSavedHistory,
      });
      fireEvent.click(trigger);

      if (dismissal === "cancel") {
        fireEvent.click(screen.getByRole("button", { name: labels.cancel }));
      } else {
        fireEvent.keyDown(document, { key: "Escape" });
      }

      expect(screen.queryByRole("alertdialog")).toBeNull();
      expect(document.activeElement).toBe(trigger);
      expect(onDeleteSavedHistory).not.toHaveBeenCalled();
    },
  );

  it("prevents delete actions while disabled", () => {
    const { onDeleteSavedHistory } = renderControl({ disabled: true });
    const trigger = screen.getByRole("button", {
      name: labels.deleteSavedHistory,
    });

    expect(trigger).toHaveProperty("disabled", true);
    fireEvent.click(trigger);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onDeleteSavedHistory).not.toHaveBeenCalled();
  });

  it("downloads the successful account export using the server filename", async () => {
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:account-export");
    const revokeObjectURL = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response('{"rooms":[]}', {
          headers: {
            "content-disposition":
              "attachment; filename*=UTF-8''wheelrouter-history-2026-09-24.json",
            "content-type": "application/json",
          },
          status: 200,
        }),
      ),
    );

    renderControl();
    fireEvent.click(
      screen.getByRole("button", { name: labels.exportAccountHistory }),
    );

    expect(await screen.findByText(labels.accountHistoryExported)).toBeTruthy();
    expect(fetch).toHaveBeenCalledWith("/api/chat/rooms/export", {
      credentials: "same-origin",
      headers: { accept: "application/json" },
      method: "GET",
    });
    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(click).toHaveBeenCalledOnce();
    expect((click.mock.contexts[0] as HTMLAnchorElement | undefined)?.download).toBe(
      "wheelrouter-history-2026-09-24.json",
    );
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:account-export");
  });

  it("announces export progress and prevents duplicate requests", async () => {
    let resolveResponse: ((response: Response) => void) | undefined;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveResponse = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
      () => undefined,
    );
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:account-export");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);

    renderControl();
    const exportButton = screen.getByRole("button", {
      name: labels.exportAccountHistory,
    });
    fireEvent.click(exportButton);

    expect(screen.getByText(labels.exportingAccountHistory)).toBeTruthy();
    expect(exportButton).toHaveProperty("disabled", true);
    fireEvent.click(exportButton);
    expect(fetchMock).toHaveBeenCalledOnce();

    resolveResponse?.(new Response("{}", { status: 200 }));
    expect(await screen.findByText(labels.accountHistoryExported)).toBeTruthy();
  });

  it("reports export failures without starting a download", async () => {
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("Unauthorized", { status: 401 })),
    );

    renderControl();
    fireEvent.click(
      screen.getByRole("button", { name: labels.exportAccountHistory }),
    );

    expect(
      await screen.findByText(labels.accountHistoryExportFailed),
    ).toBeTruthy();
    expect(click).not.toHaveBeenCalled();
    expect(screen.queryByText(labels.accountHistoryExported)).toBeNull();
  });

  it("keeps account export disabled for guests and explains why", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderControl({ signedIn: false });

    const exportButton = screen.getByRole("button", {
      name: labels.exportAccountHistory,
    });
    expect(exportButton).toHaveProperty("disabled", true);
    expect(
      screen.getByText(labels.exportAccountHistorySignInRequired),
    ).toBeTruthy();
    fireEvent.click(exportButton);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
