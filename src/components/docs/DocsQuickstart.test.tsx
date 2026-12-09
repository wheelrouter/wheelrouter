// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DocsCodeBlock, DocsQuickstart } from "./DocsQuickstart";
import { apiExamples, quickstartMarkdown } from "./docs-copy";
const writeText = vi.fn().mockResolvedValue(undefined);
vi.mock("#/lib/i18n", () => ({
  useI18n: () => ({ locale: "en", setLocale: vi.fn(), t: (key: string) => key === "common.status" ? "Status" : key }),
}));
beforeEach(() => {
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  writeText.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);
describe("Docs Quickstart interactions", () => {
  it("exposes status from the shared documentation navigation", () => {
    render(<DocsQuickstart />);
    expect(screen.getByRole("link", { name: "Status" }).getAttribute("href")).toBe("/status?locale=en");
  });
  it("changes API examples with arrow keys and copies the selected real snippet", async () => {
    render(
      <DocsCodeBlock examples={apiExamples} locale="en" label="API example" />,
    );
    const python = screen.getByRole("tab", { name: "Python" });
    python.focus();
    fireEvent.keyDown(python, { key: "End" });
    expect(
      screen.getByRole("tab", { name: "Shell" }).getAttribute("aria-selected"),
    ).toBe("true");
    expect(document.activeElement).toBe(
      screen.getByRole("tab", { name: "Shell" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Copy code" }));
    expect(writeText).toHaveBeenCalledWith(apiExamples.Shell);
    expect(await screen.findByRole("button", { name: "Copied" })).toBeTruthy();
  });
  it("reports clipboard rejection instead of claiming success", async () => {
    writeText.mockRejectedValueOnce(new Error("denied"));
    render(
      <DocsCodeBlock examples={apiExamples} locale="en" label="API example" />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Copy code" }));
    expect(
      await screen.findByText(
        "Copy failed. Select and copy the text manually.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Copied" })).toBeNull();
  });
  it("searches actual guide links and restores focus after Escape", () => {
    render(<DocsQuickstart />);
    const trigger = screen.getAllByRole("button", {
      name: /Search documentation/,
    })[0];
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Search documentation" });
    fireEvent.change(within(dialog).getByRole("textbox"), {
      target: { value: "authentication" },
    });
    const link = within(dialog).getByRole("link", { name: "Authentication" });
    expect(link.getAttribute("href")).toBe(
      "/docs?guide=advanced&locale=en#key-limit-recovery",
    );
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(document.body.style.overflow).toBe("");
  });
  it("keeps assistant search honest and does not present a generated response", () => {
    render(<DocsQuickstart />);
    fireEvent.click(screen.getByRole("button", { name: "Ask Assistant" }));
    const dialog = screen.getByRole("dialog", {
      name: "Documentation assistant",
    });
    expect(
      within(dialog).getByText(/AI answers are not connected/),
    ).toBeTruthy();
    expect(
      within(dialog)
        .getByRole("link", { name: "Open Chat" })
        .getAttribute("href"),
    ).toBe("/chat?locale=en");
    fireEvent.change(within(dialog).getByRole("textbox"), {
      target: { value: "definitely missing guide" },
    });
    expect(within(dialog).getByText(/No matching documentation/)).toBeTruthy();
  });
  it("exports bilingual Markdown with API examples and actual package limitations", () => {
    const en = quickstartMarkdown("en");
    const zh = quickstartMarkdown("zh-CN");
    expect(en).toContain(apiExamples.Shell);
    expect(en).toContain("not published yet");
    expect(en).toContain("/llms-full.txt");
    expect(zh).toContain("# 快速开始");
    expect(zh).toContain("尚未发布");
    expect(en).not.toContain("npm install @ai-gateway/agent");
  });
});
