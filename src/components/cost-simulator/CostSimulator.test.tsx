// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CostSimulator } from "./CostSimulator";
const state = vi.hoisted(() => ({ locale: "en", user: "user-a" }));
vi.mock("#/lib/i18n", () => ({
  useI18n: () => ({ locale: state.locale, t: (key: string) => key }),
}));
vi.mock("#/lib/auth-client", () => ({
  authClient: { useSession: () => ({ data: { user: { id: state.user } } }) },
}));
vi.mock("#/components/chat/ChatModelIcon", () => ({
  ChatModelIcon: () => null,
}));
const sample = {
  apiType: "completions",
  promptTokens: 1000,
  completionTokens: 500,
  costMicroUsd: 3000,
  cachedTokens: 0,
  cacheWriteTokens: 0,
  responseCached: false,
};
const selectedTarget = "openai/gpt-4o-mini";
function fixtureFetch(input: RequestInfo | URL): Promise<Response> {
  const url = new URL(String(input), "http://localhost");
  if (url.pathname.startsWith("/api/discovery/models/"))
    return Promise.resolve(new Response("", { status: 503 }));
  const workspaceId = url.searchParams.get("workspace"),
    model = url.searchParams.get("model");
  return Promise.resolve(
    Response.json(
      !workspaceId
        ? {
            workspaces: [
              { id: "one", name: "One" },
              { id: "two", name: "Two" },
            ],
          }
        : model
          ? { workspaceId, model, rows: [sample] }
          : {
              workspaceId,
              models: workspaceId === "one" ? ["source/text"] : [],
            },
    ),
  );
}
beforeEach(() => {
  state.locale = "en";
  state.user = "user-a";
  vi.stubGlobal("fetch", vi.fn(fixtureFetch));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
async function pickSource() {
  await waitFor(() =>
    expect(screen.getByLabelText("Source model").hasAttribute("disabled")).toBe(
      false,
    ),
  );
  fireEvent.click(screen.getByLabelText("Source model"));
  fireEvent.click(await screen.findByRole("button", { name: "source/text" }));
}
async function chooseSource() {
  await pickSource();
  await screen.findByText("1 recent generations loaded.");
}
async function chooseTarget() {
  fireEvent.click(screen.getByLabelText("Compare against"));
  fireEvent.change(screen.getByRole("searchbox"), {
    target: { value: selectedTarget },
  });
  const option = await screen.findByRole("button", {
    name: "OpenAI: GPT-4o-mini",
  });
  fireEvent.click(option);
}
describe("Cost Simulator form", () => {
  it("loads real history then calculates an explicitly labeled fallback without inference", async () => {
    render(<CostSimulator />);
    await chooseSource();
    await chooseTarget();
    fireEvent.click(screen.getByRole("button", { name: "Run Simulation" }));
    await screen.findByRole("heading", { name: "Simulation results" });
    expect(screen.getByText("Catalog estimate")).toBeTruthy();
    expect(screen.getByText("$0.003")).toBeTruthy();
    expect(
      vi
        .mocked(fetch)
        .mock.calls.every(([url]) => !String(url).includes("chat/completions")),
    ).toBe(true);
    fireEvent.click(
      screen.getByRole("button", { name: /Remove.*GPT-4o-mini/ }),
    );
    expect(
      screen.queryByRole("heading", { name: "Simulation results" }),
    ).toBeNull();
    expect(
      screen
        .getByRole("button", { name: "Run Simulation" })
        .hasAttribute("disabled"),
    ).toBe(true);
  });
  it("does not restore old history after switching workspace while a request is pending", async () => {
    let finish: ((response: Response) => void) | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) =>
        String(input).includes("&model=")
          ? new Promise<Response>((resolve) => {
              finish = resolve;
            })
          : fixtureFetch(input),
      ),
    );
    render(<CostSimulator />);
    await pickSource();
    fireEvent.change(screen.getByLabelText("Workspace"), {
      target: { value: "two" },
    });
    await screen.findByText("No recent generations in this workspace.");
    finish?.(
      Response.json({
        workspaceId: "one",
        model: "source/text",
        rows: [sample],
      }),
    );
    await waitFor(() =>
      expect(screen.queryByText("1 recent generations loaded.")).toBeNull(),
    );
    expect(
      screen
        .getByRole("button", { name: "Run Simulation" })
        .hasAttribute("disabled"),
    ).toBe(true);
  });
  it("supports shortcut selection, removal and Chinese empty history", async () => {
    state.locale = "zh-CN";
    render(<CostSimulator />);
    await screen.findByRole("option", { name: "One" });
    const chip = screen
      .getAllByRole("button")
      .find((button) => button.hasAttribute("aria-pressed"))!;
    fireEvent.click(chip);
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /移除/ }));
    expect(chip.getAttribute("aria-pressed")).toBe("false");
    fireEvent.change(screen.getByLabelText("工作区"), {
      target: { value: "two" },
    });
    await screen.findByText("此工作区暂无生成记录。");
  });
  it("shows sign-in state without fabricated source options", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 401 })),
    );
    render(<CostSimulator />);
    await screen.findByRole("link", { name: "Sign In" });
    expect(screen.queryByRole("option", { name: "source/text" })).toBeNull();
    expect(
      screen
        .getByRole("button", { name: "Run Simulation" })
        .hasAttribute("disabled"),
    ).toBe(true);
  });
});

it("clears private history immediately when the authenticated user changes", async () => {
  const view = render(<CostSimulator />);
  await chooseSource();
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Promise<Response>(() => {})),
  );
  state.user = "user-b";
  view.rerender(<CostSimulator />);
  expect(screen.queryByText("1 recent generations loaded.")).toBeNull();
  expect(screen.queryByRole("option", { name: "One" })).toBeNull();
});
