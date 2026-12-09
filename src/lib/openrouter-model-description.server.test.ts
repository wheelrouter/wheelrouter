import { describe, expect, it, vi } from "vitest";

import {
  isTruncatedDescription,
  resolveOpenRouterModelDescription,
} from "#/lib/openrouter-model-description.server";

const MODEL_ID = "moonshotai/kimi-k3";
const MODEL_URL = "https://openrouter.ai/moonshotai/kimi-k3";
const CATALOG_SUMMARY =
  "Kimi K3 is a multimodal reasoning model for complex coding and long-horizon agentic workflows...";
const FULL_DESCRIPTION =
  "Kimi K3 is a multimodal reasoning model for complex coding and long-horizon agentic workflows. It supports tool use, image inputs, and iterative debugging across large repositories.";
const KIMI_CATALOG_SUMMARY =
  "Kimi K3 is a 2.8T parameter open-weight multimodal reasoning model from Moonshot AI. It is suited for complex coding, knowledge work, and long-horizon agentic workflows...";
const KIMI_FULL_DESCRIPTION =
  "Kimi K3 is a 2.8T parameter open-weight multimodal reasoning model from Moonshot AI. It is suited for complex coding, knowledge work, and long-horizon agentic workflows, and is particularly strong at navigating large repositories, using tools, debugging, and iterating against images, logs, tests, and runtime feedback. Its architecture uses KDA & Attention Residuals for computational efficiency.";

function flightScript(value: unknown): string {
  return `<script>${`self.__next_f.push(${JSON.stringify([1, value])})`}</script>`;
}

describe("OpenRouter model description resolver", () => {
  it("returns a complete catalog description without making a request", async () => {
    const fetchImpl = vi.fn<typeof fetch>();

    const result = await resolveOpenRouterModelDescription(
      MODEL_ID,
      FULL_DESCRIPTION,
      fetchImpl,
    );

    expect(result).toEqual({
      completeness: "full",
      description: FULL_DESCRIPTION,
      isSummary: false,
      source: "catalog",
      sourceUrl: null,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("uses a reliable full description from official JSON-LD", async () => {
    const html = `
      <html>
        <head>
          <meta name="description" content="${CATALOG_SUMMARY}">
          <script type="application/ld+json">
            ${JSON.stringify({
              "@context": "https://schema.org",
              "@type": "SoftwareApplication",
              description: FULL_DESCRIPTION,
            })}
          </script>
        </head>
      </html>
    `;
    const fetchImpl = vi.fn<typeof fetch>(
      async () =>
        new Response(html, {
          headers: { "content-type": "text/html" },
        }),
    );

    const result = await resolveOpenRouterModelDescription(
      MODEL_ID,
      CATALOG_SUMMARY,
      fetchImpl,
    );

    expect(result).toEqual({
      completeness: "full",
      description: FULL_DESCRIPTION,
      isSummary: false,
      source: "model-page-json-ld",
      sourceUrl: MODEL_URL,
    });
    expect(fetchImpl).toHaveBeenCalledWith(MODEL_URL, {
      headers: {
        accept: "text/html,application/xhtml+xml",
      },
      redirect: "error",
      signal: expect.any(AbortSignal),
    });
  });

  it("falls back to a reliable Open Graph description", async () => {
    const encodedDescription = FULL_DESCRIPTION.replace(
      "tool use",
      "tool use &amp; orchestration",
    );
    const fetchImpl = vi.fn<typeof fetch>(
      async () =>
        new Response(
          `<meta content="${encodedDescription}" property="og:description">`,
        ),
    );

    const result = await resolveOpenRouterModelDescription(
      MODEL_ID,
      CATALOG_SUMMARY,
      fetchImpl,
    );

    expect(result).toMatchObject({
      completeness: "full",
      isSummary: false,
      source: "model-page-meta",
      sourceUrl: MODEL_URL,
    });
    expect(result.description).toContain("tool use & orchestration");
  });

  it("keeps the catalog summary when official metadata is still truncated", async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () =>
        new Response(`
        <script type="application/ld+json">
          ${JSON.stringify({ description: CATALOG_SUMMARY })}
        </script>
        <meta name="description" content="${CATALOG_SUMMARY}">
      `),
    );

    const result = await resolveOpenRouterModelDescription(
      MODEL_ID,
      CATALOG_SUMMARY,
      fetchImpl,
    );

    expect(result).toEqual({
      completeness: "summary",
      description: CATALOG_SUMMARY,
      isSummary: true,
      source: "catalog",
      sourceUrl: MODEL_URL,
    });
  });

  it("does not accept unrelated structured metadata as the model description", async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () =>
        new Response(`
        <script type="application/ld+json">
          ${JSON.stringify({
            "@type": "WebSite",
            description:
              "OpenRouter is a unified interface for browsing and calling AI models from many providers.",
          })}
        </script>
      `),
    );

    const result = await resolveOpenRouterModelDescription(
      MODEL_ID,
      CATALOG_SUMMARY,
      fetchImpl,
    );

    expect(result.isSummary).toBe(true);
    expect(result.description).toBe(CATALOG_SUMMARY);
  });

  it("prefers the matching model payload over visible text and SEO summaries", async () => {
    const visibleDescription = KIMI_FULL_DESCRIPTION.replace(
      " Its architecture uses KDA & Attention Residuals for computational efficiency.",
      "",
    );
    const modelPayload = `3e:["$","component",null,{"model":${JSON.stringify({
      description: KIMI_FULL_DESCRIPTION.replace("&", "&amp;"),
      name: "MoonshotAI: Kimi K3",
      slug: MODEL_ID,
    })}}]`;
    const html = `
      <html>
        <head>
          <meta name="description" content="Kimi K3 is a 2.8T parameter open-weight multimodal reasoning model from Moonshot AI. Pricing and benchmark summary only.">
        </head>
        <body>
          <div class="text-prose"><p>${visibleDescription}</p></div>
          ${flightScript(modelPayload)}
        </body>
      </html>
    `;
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response(html));

    const result = await resolveOpenRouterModelDescription(
      MODEL_ID,
      KIMI_CATALOG_SUMMARY,
      fetchImpl,
    );

    expect(result).toEqual({
      completeness: "full",
      description: KIMI_FULL_DESCRIPTION,
      isSummary: false,
      source: "model-page-payload",
      sourceUrl: MODEL_URL,
    });
  });

  it("uses a visible model paragraph when no matching payload is available", async () => {
    const html = `
      <script>throw new Error("must never execute")</script>
      <style><p>${KIMI_FULL_DESCRIPTION} Hidden CSS text.</p></style>
      <main>
        <div class="text-prose">
          <p>${KIMI_FULL_DESCRIPTION.replace("&", "&#38;")}</p>
        </div>
      </main>
    `;
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response(html));

    const result = await resolveOpenRouterModelDescription(
      MODEL_ID,
      KIMI_CATALOG_SUMMARY,
      fetchImpl,
    );

    expect(result).toMatchObject({
      description: KIMI_FULL_DESCRIPTION,
      isSummary: false,
      source: "model-page-visible",
    });
  });

  it("rejects payload descriptions belonging to a different model", async () => {
    const unrelatedPayload = `46:["$","component",null,{"model":${JSON.stringify(
      {
        description: KIMI_FULL_DESCRIPTION,
        slug: "moonshotai/a-different-model",
      },
    )}}]`;
    const fetchImpl = vi.fn<typeof fetch>(
      async () => new Response(flightScript(unrelatedPayload)),
    );

    const result = await resolveOpenRouterModelDescription(
      MODEL_ID,
      KIMI_CATALOG_SUMMARY,
      fetchImpl,
    );

    expect(result).toMatchObject({
      description: KIMI_CATALOG_SUMMARY,
      isSummary: true,
      source: "catalog",
    });
  });

  it("rejects active-content descriptions even when the model id matches", async () => {
    const maliciousDescription = `${KIMI_FULL_DESCRIPTION} &lt;script&gt;globalThis.compromised = true&lt;/script&gt;`;
    const maliciousPayload = `3e:["$","component",null,{"model":${JSON.stringify(
      {
        description: maliciousDescription,
        slug: MODEL_ID,
      },
    )}}]`;
    const fetchImpl = vi.fn<typeof fetch>(
      async () => new Response(flightScript(maliciousPayload)),
    );

    const result = await resolveOpenRouterModelDescription(
      MODEL_ID,
      KIMI_CATALOG_SUMMARY,
      fetchImpl,
    );

    expect(result).toMatchObject({
      description: KIMI_CATALOG_SUMMARY,
      isSummary: true,
      source: "catalog",
    });
    expect(
      (globalThis as typeof globalThis & { compromised?: boolean }).compromised,
    ).toBeUndefined();
  });

  it("ignores oversized embedded scripts and descriptions", async () => {
    const oversizedScript = flightScript(`x:${"a".repeat(256_001)}`);
    const oversizedDescription = `${KIMI_CATALOG_SUMMARY.replace(
      /\.\.\.$/,
      "",
    )} ${"detail ".repeat(3_000)}`;
    const oversizedPayload = flightScript(
      `3e:["$","component",null,{"model":${JSON.stringify({
        description: oversizedDescription,
        slug: MODEL_ID,
      })}}]`,
    );
    const fetchImpl = vi.fn<typeof fetch>(
      async () => new Response(`${oversizedScript}${oversizedPayload}`),
    );

    const result = await resolveOpenRouterModelDescription(
      MODEL_ID,
      KIMI_CATALOG_SUMMARY,
      fetchImpl,
    );

    expect(result).toMatchObject({
      description: KIMI_CATALOG_SUMMARY,
      isSummary: true,
      source: "catalog",
    });
  });

  it("rejects an oversized response even without a content-length header", async () => {
    const oversizedHtml = `<p>${"x".repeat(2_000_001)}</p>`;
    const fetchImpl = vi.fn<typeof fetch>(
      async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode(oversizedHtml));
              controller.close();
            },
          }),
        ),
    );

    const result = await resolveOpenRouterModelDescription(
      MODEL_ID,
      KIMI_CATALOG_SUMMARY,
      fetchImpl,
    );

    expect(result).toMatchObject({
      description: KIMI_CATALOG_SUMMARY,
      isSummary: true,
      source: "catalog",
    });
  });

  it("bounds deeply nested structured metadata", async () => {
    let nestedMetadata: Record<string, unknown> = {
      description: FULL_DESCRIPTION,
    };
    for (let depth = 0; depth < 100; depth += 1) {
      nestedMetadata = { child: nestedMetadata };
    }
    const fetchImpl = vi.fn<typeof fetch>(
      async () =>
        new Response(
          `<script type="application/ld+json">${JSON.stringify(
            nestedMetadata,
          )}</script>`,
        ),
    );

    const result = await resolveOpenRouterModelDescription(
      MODEL_ID,
      CATALOG_SUMMARY,
      fetchImpl,
    );

    expect(result).toMatchObject({
      description: CATALOG_SUMMARY,
      isSummary: true,
      source: "catalog",
    });
  });

  it("degrades to an explicit summary on network failure", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => {
      throw new DOMException("The operation was aborted.", "AbortError");
    });

    await expect(
      resolveOpenRouterModelDescription(MODEL_ID, CATALOG_SUMMARY, fetchImpl),
    ).resolves.toEqual({
      completeness: "summary",
      description: CATALOG_SUMMARY,
      isSummary: true,
      source: "catalog",
      sourceUrl: MODEL_URL,
    });
  });

  it("never fetches an invalid or attacker-controlled model URL", async () => {
    const fetchImpl = vi.fn<typeof fetch>();

    const result = await resolveOpenRouterModelDescription(
      "https://example.com/model",
      CATALOG_SUMMARY,
      fetchImpl,
    );

    expect(result).toEqual({
      completeness: "summary",
      description: CATALOG_SUMMARY,
      isSummary: true,
      source: "catalog",
      sourceUrl: null,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("recognizes ASCII and Unicode trailing ellipses", () => {
    expect(isTruncatedDescription("A catalog summary...")).toBe(true);
    expect(isTruncatedDescription("A catalog summary…")).toBe(true);
    expect(isTruncatedDescription("A complete description.")).toBe(false);
  });
});
