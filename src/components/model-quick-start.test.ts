// @vitest-environment jsdom

import { createElement } from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  MODEL_EMBEDDINGS_QUICK_START_ENDPOINT,
  MODEL_QUICK_START_ENDPOINT,
  ModelQuickStart,
  buildModelQuickStartSnippets,
} from "./model-quick-start";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("buildModelQuickStartSnippets", () => {
  it("builds executable chat curl and JavaScript without embedding a key", () => {
    const [curl, javascript] = buildModelQuickStartSnippets(
      "moonshotai/kimi-k3",
      "chat-completions",
    );

    expect(MODEL_QUICK_START_ENDPOINT).toBe("/api/v1/chat/completions");
    expect(curl.code).toContain("/api/v1/chat/completions");
    expect(curl.code).toContain("Bearer ${AI_GATEWAY_API_KEY}");
    expect(curl.code).toContain('"model":"moonshotai/kimi-k3"');
    expect(curl.code).toContain('"messages"');
    expect(javascript.code).toContain("client.chat.completions.create");
    expect(javascript.code).toContain("process.env.AI_GATEWAY_API_KEY");
    expect(javascript.code).toContain('model: "moonshotai/kimi-k3"');
    expect(`${curl.code}\n${javascript.code}`).not.toMatch(/sk-[a-z0-9_-]+/i);
  });

  it("builds executable embeddings curl and JavaScript", () => {
    const [curl, javascript] = buildModelQuickStartSnippets(
      "openai/text-embedding-3-small",
      "embeddings",
    );

    expect(MODEL_EMBEDDINGS_QUICK_START_ENDPOINT).toBe("/api/v1/embeddings");
    expect(curl.code).toContain("/api/v1/embeddings");
    expect(curl.code).toContain(
      '"input":"Hello from WheelRouter","model":"openai/text-embedding-3-small"',
    );
    expect(curl.code).not.toContain('"messages"');
    expect(javascript.code).toContain("client.embeddings.create");
    expect(javascript.code).toContain('model: "openai/text-embedding-3-small"');
    expect(javascript.code).toContain("input: 'Hello from WheelRouter'");
    expect(javascript.code).not.toContain("chat.completions");
  });
});

describe("ModelQuickStart", () => {
  it("renders executable chat examples for a callable text model", () => {
    renderQuickStart({
      inputModalities: ["text", "image"],
      outputModalities: ["text"],
    });

    expect(screen.getByText(/chat completions endpoint/i)).toBeTruthy();
    expect(screen.getByText(/client\.chat\.completions\.create/)).toBeTruthy();
    expect(screen.getAllByRole("button")).toHaveLength(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("renders executable embedding examples for a callable embedding model", () => {
    renderQuickStart({
      inputModalities: ["text"],
      modelId: "openai/text-embedding-3-small",
      outputModalities: ["embeddings"],
    });

    expect(screen.getByText(/embeddings endpoint/i)).toBeTruthy();
    expect(screen.getByText(/client\.embeddings\.create/)).toBeTruthy();
    expect(screen.queryByText(/chat\.completions/)).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(2);
  });

  it.each([
    {
      expectedReason: "Speech generation is not executable yet",
      modality: "speech",
    },
    {
      expectedReason: "Image generation is not executable yet",
      modality: "image",
    },
    {
      expectedReason: "Reranking is not executable yet",
      modality: "rerank",
    },
  ])(
    "shows a planned $modality state without fake executable snippets",
    ({ expectedReason, modality }) => {
      renderQuickStart({
        inputModalities: ["text"],
        outputModalities: [modality],
      });

      const alert = screen.getByRole("alert");
      expect(alert.getAttribute("data-runtime-status")).toBe("planned");
      expect(alert.textContent).toContain("Runtime support is planned");
      expect(alert.textContent).toContain(expectedReason);
      expect(screen.queryByRole("button")).toBeNull();
      expect(screen.queryByRole("code")).toBeNull();
      expect(
        screen.getByRole("link", { name: "Choose a callable model" }),
      ).toBeTruthy();
    },
  );

  it("shows an unavailable unknown-modality state without a request", () => {
    renderQuickStart({
      inputModalities: ["telepathy"],
      outputModalities: ["other"],
    });

    const alert = screen.getByRole("alert");
    expect(alert.getAttribute("data-runtime-status")).toBe("unavailable");
    expect(alert.textContent).toContain("Runtime support unavailable");
    expect(alert.textContent).toContain(
      "No executable runtime endpoint matches",
    );
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("code")).toBeNull();
  });

  it("copies an executable snippet and announces success", async () => {
    const writeText = vi.fn(async (_value: string) => undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    renderQuickStart();

    fireEvent.click(screen.getByRole("button", { name: "Copy curl" }));

    await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    expect(writeText.mock.calls[0]?.[0]).toContain("/api/v1/chat/completions");
    expect(screen.getByText("curl Copied").textContent).toBe("curl Copied");
  });

  it("announces clipboard failure for an executable snippet", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: vi.fn(async () => {
          throw new Error("denied");
        }),
      },
    });
    renderQuickStart({
      locale: "zh-CN",
    });

    fireEvent.click(screen.getByRole("button", { name: "复制 JavaScript" }));

    await waitFor(() =>
      expect(screen.getByText("复制失败，请选中代码后手动复制。")).toBeTruthy(),
    );
  });
});

function renderQuickStart(
  overrides: Partial<Parameters<typeof ModelQuickStart>[0]> = {},
) {
  return render(
    createElement(ModelQuickStart, {
      inputModalities: ["text"],
      isCallable: true,
      locale: "en",
      modelId: "openai/gpt-4o-mini",
      outputModalities: ["text"],
      ...overrides,
    }),
  );
}
