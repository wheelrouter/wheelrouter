import { describe, expect, it, vi } from "vitest";

import { toProviderChatCompletionBody } from "#/lib/provider-adapters/chat-completions.server";
import {
  applyChatServerToolResponseHeaders,
  ChatServerToolExecutionError,
  hasRequestedChatServerToolWork,
  isExecutableChatServerTool,
  listChatServerToolCapabilities,
  prepareChatServerTools,
} from "#/lib/ai/server-tools";

const now = () => new Date("2026-09-20T01:02:03.456Z");
const publicDns = async () => ["8.8.8.8"];

describe("chat server-tool capabilities", () => {
  it("exposes safe fetch and conditionally exposes configured search", () => {
    expect(listChatServerToolCapabilities({}).data).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "openrouter:web_fetch", status: "available" }),
      expect.objectContaining({ id: "openrouter:web_search", status: "unavailable", unavailable_reason: "search_provider_not_configured" }),
      expect.objectContaining({ id: "openrouter:datetime", status: "available" }),
    ]));
    const configured = { WHEELROUTER_WEB_SEARCH_ENDPOINT: "https://search.example.com/v1/search" };
    expect(listChatServerToolCapabilities(configured).data.find(({ id }) => id === "openrouter:web_search")).toMatchObject({ status: "available", supports_streaming: true });
    expect(isExecutableChatServerTool("openrouter:web_search", configured)).toBe(true);
    expect(isExecutableChatServerTool("openrouter:web_search", {})).toBe(false);
  });

  it("does not read the search credential while inspecting capabilities", () => {
    let credentialReads = 0;
    const env = {
      WHEELROUTER_WEB_SEARCH_ENDPOINT: "https://search.example.com/v1/search",
      get WHEELROUTER_WEB_SEARCH_API_KEY(): string {
        credentialReads += 1;
        throw new Error("credential must not be read during capability checks");
      },
    };

    expect(listChatServerToolCapabilities(env).data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "openrouter:web_search",
          status: "available",
        }),
      ]),
    );
    expect(isExecutableChatServerTool("openrouter:web_search", env)).toBe(true);
    expect(credentialReads).toBe(0);
  });

  it("detects only enabled server-tool work", () => {
    expect(
      hasRequestedChatServerToolWork({
        tools: [{ type: "openrouter:datetime" }],
      }),
    ).toBe(true);
    expect(
      hasRequestedChatServerToolWork({
        max_tool_calls: 0,
        tools: [{ type: "openrouter:web_fetch" }],
      }),
    ).toBe(false);
    expect(
      hasRequestedChatServerToolWork({
        tool_choice: "none",
        tools: [{ type: "openrouter:web_search" }],
      }),
    ).toBe(false);
    expect(
      hasRequestedChatServerToolWork({
        tools: [{ function: { name: "lookup" }, type: "function" }],
      }),
    ).toBe(false);
  });
});

describe("prepareChatServerTools", () => {
  it("executes Datetime once and removes it before provider dispatch", async () => {
    const result = await prepareChatServerTools({ messages: [{ content: "What time is it?", role: "user" }], model: "openai/gpt-4.1-mini", stream: true, tools: [{ type: "openrouter:datetime" }] }, { now });
    expect(result.executions).toEqual([expect.objectContaining({ id: "openrouter:datetime", output: expect.objectContaining({ iso_8601: "2026-09-20T01:02:03.456Z" }) })]);
    expect(result.body.tools).toBeUndefined();
    expect(result.body.messages).toEqual([expect.objectContaining({ content: expect.stringContaining("2026-09-20T01:02:03.456Z"), role: "system" }), { content: "What time is it?", role: "user" }]);
    expect(toProviderChatCompletionBody(result.body, { model: "gpt-4.1-mini" }).tools).toBeUndefined();
  });

  it("preserves function tools and respects disabled execution", async () => {
    const functionTool = { function: { name: "lookup", parameters: { type: "object" } }, type: "function" };
    const result = await prepareChatServerTools({ max_tool_calls: 0, messages: [{ content: "Hello", role: "user" }], tools: [{ type: "openrouter:datetime" }, functionTool] });
    expect(result.executions).toEqual([]);
    expect(result.body.tools).toEqual([functionTool]);
  });

  it("executes a configured search provider and injects bounded results", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response(JSON.stringify({ results: [
      { title: "Result", url: "https://docs.example.com/page", snippet: "Useful text" },
      { title: "Unsafe", url: "http://127.0.0.1/private", snippet: "discard" },
    ] }), { headers: { "content-type": "application/json" } }));
    const result = await prepareChatServerTools({ messages: [{ role: "user", content: "current release notes" }], tools: [{ type: "openrouter:web_search" }] }, {
      env: { WHEELROUTER_WEB_SEARCH_ENDPOINT: "https://search.example.com/v1/search", WHEELROUTER_WEB_SEARCH_API_KEY: "secret" }, fetch, now, resolveHost: publicDns,
    });
    expect(fetch).toHaveBeenCalledWith(new URL("https://search.example.com/v1/search"), expect.objectContaining({ method: "POST", redirect: "error", headers: expect.objectContaining({ authorization: "Bearer secret" }) }));
    expect(result.executions).toEqual([expect.objectContaining({ id: "openrouter:web_search", output: { query: "current release notes", results: [{ title: "Result", url: "https://docs.example.com/page", snippet: "Useful text" }] } })]);
    expect(JSON.stringify(result.body)).not.toContain("Bearer secret");
  });

  it("fetches a public HTTPS text URL and follows only revalidated redirects", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: "https://cdn.example.com/page" } }))
      .mockResolvedValueOnce(new Response("hello world", { headers: { "content-type": "text/plain; charset=utf-8" } }));
    const result = await prepareChatServerTools({ messages: [{ role: "user", content: "Read https://example.com/start" }], tools: [{ type: "openrouter:web_fetch" }] }, { fetch, now, resolveHost: publicDns });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(result.executions).toEqual([expect.objectContaining({ id: "openrouter:web_fetch", output: { content: "hello world", content_type: "text/plain", url: "https://cdn.example.com/page" } })]);
  });

  it.each([
    "http://example.com/page",
    "https://localhost/page",
    "https://127.0.0.1/page",
    "https://10.0.0.1/page",
    "https://169.254.169.254/latest/meta-data",
    "https://user:pass@example.com/page",
    "https://example.com:8443/page",
  ])("rejects unsafe fetch target %s", async (url) => {
    await expect(prepareChatServerTools({ messages: [{ role: "user", content: url }], tools: [{ type: "openrouter:web_fetch" }] }, { fetch: vi.fn(), resolveHost: publicDns })).rejects.toMatchObject({ code: "unsafe_tool_url" } satisfies Partial<ChatServerToolExecutionError>);
  });

  it("rejects DNS rebinding and non-text or oversized responses", async () => {
    await expect(prepareChatServerTools({ messages: [{ role: "user", content: "https://example.com" }], tools: [{ type: "openrouter:web_fetch" }] }, { fetch: vi.fn(), resolveHost: async () => ["192.168.1.20"] })).rejects.toMatchObject({ code: "unsafe_tool_url" });
    await expect(prepareChatServerTools({ messages: [{ role: "user", content: "https://example.com" }], tools: [{ type: "openrouter:web_fetch" }] }, { fetch: vi.fn().mockResolvedValue(new Response("binary", { headers: { "content-type": "application/octet-stream" } })), resolveHost: publicDns })).rejects.toMatchObject({ code: "web_fetch_unsupported_content_type" });
    await expect(prepareChatServerTools({ messages: [{ role: "user", content: "https://example.com" }], tools: [{ type: "openrouter:web_fetch" }] }, { fetch: vi.fn().mockResolvedValue(new Response("small", { headers: { "content-length": String(300_000), "content-type": "text/plain" } })), resolveHost: publicDns })).rejects.toMatchObject({ code: "web_fetch_response_too_large" });
  });

  it("adds auditable response headers", async () => {
    const prepared = await prepareChatServerTools({ messages: [{ content: "Date?", role: "user" }], tools: [{ type: "openrouter:datetime" }] }, { now });
    const response = applyChatServerToolResponseHeaders(new Response("ok"), prepared.executions);
    await expect(response.text()).resolves.toBe("ok");
    expect(response.headers.get("x-gateway-server-tools")).toBe("openrouter:datetime");
    expect(response.headers.get("x-gateway-server-tool-count")).toBe("1");
  });
});
