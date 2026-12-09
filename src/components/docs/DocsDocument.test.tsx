// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CookbookDocument } from "./CookbookDocument";
import { AgentDocument } from "./AgentDocument";
import { DocsQuickstart, type DocsDocument } from "./DocsQuickstart";
const state = vi.hoisted(() => ({ locale: "en" }));
vi.mock("#/lib/i18n", () => ({
  useI18n: () => ({ locale: state.locale, setLocale: vi.fn(), t: (key: string) => key === "common.status" ? "Status" : key }),
}));
const writeText = vi.fn().mockResolvedValue(undefined);
beforeEach(() => {
  state.locale = "en";
  writeText.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
});
afterEach(cleanup);
describe("Independent documentation collections", () => {
  it.each(["docs", "api", "client", "agent", "cookbook"] as const)(
    "selects only %s and uses independent collection URLs",
    (section) => {
      const document: DocsDocument = {
        section,
        title: "Current article",
        eyebrow: "Group",
        subtitle: "Description",
        groups: [
          {
            label: "Current group",
            items: [
              { label: "Current article", href: "#overview", active: true },
            ],
          },
        ],
        toc: [{ id: "details", label: "Details" }],
        markdown: "article",
      };
      render(
        <DocsQuickstart document={document}>
          <section id="details">Body</section>
        </DocsQuickstart>,
      );
      const tabs = within(
        screen.getByRole("navigation", { name: "Documentation sections" }),
      ).getAllByRole("link");
      expect(
        tabs.filter((tab) => tab.getAttribute("aria-current") === "page"),
      ).toHaveLength(1);
      expect(
        tabs[
          ["docs", "api", "client", "agent", "cookbook"].indexOf(section)
        ].getAttribute("aria-current"),
      ).toBe("page");
      expect(tabs.map((tab) => tab.getAttribute("href"))).toEqual([
        "/docs?locale=en",
        "/docs/api_reference/overview?locale=en",
        "/docs/client-sdks/overview?locale=en",
        "/docs/agent-sdk/overview?locale=en",
        "/docs/cookbook/get-started/quickstart?locale=en",
      ]);
    },
  );
  it("copies the rendered Cookbook through its final section and copies a separate real SDK prompt", async () => {
    render(<CookbookDocument />);
    fireEvent.click(screen.getByRole("button", { name: "Copy page" }));
    await screen.findByRole("button", { name: "Copied" });
    const markdown = writeText.mock.calls[0][0];
    expect(markdown).toContain("# Quickstart: Build a Chat App");
    expect(markdown).toContain("**Goal:**");
    expect(markdown).toContain("input.close();");
    expect(markdown).toContain("## [Next steps](#next-steps)");
    expect(markdown).toContain("baseURL: process.env.AI_GATEWAY_BASE_URL");
    expect(markdown).not.toContain("Copy prompt");
    fireEvent.click(screen.getByRole("button", { name: "Copy prompt" }));
    expect(writeText.mock.calls[1][0]).toContain(
      "published openai npm package",
    );
    expect(writeText.mock.calls[1][0]).not.toContain("@ai-gateway/");
  });
  it("reports prompt clipboard failure and searches only the current collection", async () => {
    render(<CookbookDocument />);
    writeText.mockRejectedValueOnce(new Error("blocked"));
    fireEvent.click(screen.getByRole("button", { name: "Copy prompt" }));
    expect(await screen.findByText("Copy failed. Try again.")).toBeTruthy();
    fireEvent.click(
      screen.getAllByRole("button", { name: /Search documentation/ })[0],
    );
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByRole("textbox"), {
      target: { value: "Stream the response" },
    });
    expect(
      within(dialog)
        .getByRole("link", { name: "3. Stream the response" })
        .getAttribute("href"),
    ).toBe("#stream-response");
  });
  it("keeps Chinese Cookbook and mobile menu/TOC independently operable", () => {
    state.locale = "zh-CN";
    render(<CookbookDocument />);
    expect(
      screen.getByRole("heading", { level: 1, name: "快速开始：构建聊天应用" }),
    ).toBeTruthy();
    const menu = screen.getByRole("button", { name: "文档菜单" });
    fireEvent.click(menu);
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    const toc = screen.getByRole("button", { name: /本页目录/ });
    fireEvent.click(toc);
    expect(toc.getAttribute("aria-expanded")).toBe("true");
  });
  it("offers an honest local assistant entry and application-managed tools", () => {
    render(<AgentDocument />);
    expect(
      screen.getByText(/There is no separate WheelRouter agent package/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ask a question…" }));
    expect(
      within(screen.getByRole("dialog")).getByText(
        /AI answers are not connected/,
      ),
    ).toBeTruthy();
  });
});
