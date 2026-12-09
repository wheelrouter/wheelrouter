import { describe, expect, it, vi } from "vitest";
import { handleOpenRouterModelDetailRequest } from "./openrouter-model-detail.server";

const model = {
  id: "deepgram/aura-2",
  description: "A speech model.",
  architecture: { input_modalities: ["text"], output_modalities: ["speech"] },
};

describe("model detail discovery failure evidence", () => {
  it("requests identity encoding so intermediaries do not leave compressed JSON undecodable", async () => {
    const fetchImpl = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (new Headers(init?.headers).get("accept-encoding") !== "identity") {
          return new Response(new Uint8Array([0x1f, 0x8b, 0x08, 0x00]), {
            headers: {
              "content-type": "application/json",
              "content-encoding": "gzip",
            },
          });
        }
        return Response.json(
          String(_input).endsWith("/endpoints")
            ? { data: { endpoints: [] } }
            : { data: model },
        );
      },
    );
    const response = await handleOpenRouterModelDetailRequest(
      "deepgram",
      "aura-2",
      fetchImpl,
    );
    expect(response.status).toBe(200);
    expect((await response.json()).data.endpointsAvailable).toBe(true);
  });
  it("does not report malformed endpoint schemas as an available empty endpoint list", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) =>
      Response.json(
        String(input).endsWith("/endpoints")
          ? { data: { message: "unexpected shape" } }
          : { data: model },
      ),
    );
    const response = await handleOpenRouterModelDetailRequest(
      "deepgram",
      "aura-2",
      fetchImpl,
    );
    expect((await response.json()).data.endpointsAvailable).toBe(false);
  });
});

function endpointFetch(endpointResponse: Response | Error) {
  return vi.fn(async (input: RequestInfo | URL) => {
    if (!String(input).endsWith("/endpoints"))
      return Response.json({ data: model });
    if (endpointResponse instanceof Error) throw endpointResponse;
    return endpointResponse;
  });
}

describe("safe endpoint failure classification", () => {
  it.each([
    [429, "rate_limited"],
    [404, "not_found"],
    [503, "upstream_error"],
    [401, "upstream_error"],
  ])(
    "distinguishes HTTP %s from an empty endpoint list",
    async (status, reason) => {
      const response = await handleOpenRouterModelDetailRequest(
        "deepgram",
        "aura-2",
        endpointFetch(
          new Response("not returned to clients", { status: Number(status) }),
        ),
      );
      const body = await response.json();
      expect(body.data).toMatchObject({
        endpoints: [],
        endpointsAvailable: false,
        endpointFacts: { state: "unavailable", reason, upstreamStatus: status },
      });
      expect(JSON.stringify(body)).not.toContain("not returned to clients");
    },
  );
  it("distinguishes invalid JSON without exposing raw body", async () => {
    const response = await handleOpenRouterModelDetailRequest(
      "deepgram",
      "aura-2",
      endpointFetch(new Response("private debug body", { status: 200 })),
    );
    const body = await response.json();
    expect(body.data.endpointFacts).toEqual({
      state: "unavailable",
      reason: "invalid_json",
      upstreamStatus: 200,
    });
    expect(JSON.stringify(body)).not.toContain("private debug body");
  });
  it.each([
    ["TypeError", "transport_error"],
    ["TimeoutError", "timeout"],
  ])("classifies %s without exposing raw messages", async (name, reason) => {
    const error = new Error("https://secret.invalid/?token=not-a-real-token");
    error.name = name;
    const response = await handleOpenRouterModelDetailRequest(
      "deepgram",
      "aura-2",
      endpointFetch(error),
    );
    const body = await response.json();
    expect(body.data.endpointFacts).toEqual({
      state: "unavailable",
      reason,
      upstreamStatus: null,
    });
    expect(JSON.stringify(body)).not.toContain("secret.invalid");
  });
  it("keeps an actual empty endpoint list distinguishable", async () => {
    const response = await handleOpenRouterModelDetailRequest(
      "deepgram",
      "aura-2",
      endpointFetch(Response.json({ data: { endpoints: [] } })),
    );
    expect((await response.json()).data).toMatchObject({
      endpointsAvailable: true,
      endpointFacts: { state: "empty", reason: null, upstreamStatus: 200 },
    });
  });
});

describe("alias target facts", () => {
  it("returns only the official alias target and skips provider discovery", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({
        data: {
          ...model,
          id: "~anthropic/claude-sonnet-latest",
          alias_target: {
            name: "Anthropic: Claude Sonnet 5",
            slug: "anthropic/claude-sonnet-5",
          },
          architecture: { output_modalities: ["text"] },
        },
      }),
    );
    const response = await handleOpenRouterModelDetailRequest(
      "~anthropic",
      "claude-sonnet-latest",
      fetchImpl,
    );
    expect((await response.json()).data).toMatchObject({
      alias: {
        kind: "alias",
        id: "~anthropic/claude-sonnet-latest",
        target: {
          id: "anthropic/claude-sonnet-5",
          name: "Anthropic: Claude Sonnet 5",
        },
      },
      endpoints: [],
      endpointsAvailable: false,
      endpointFacts: {
        state: "not_applicable",
        reason: "alias",
        upstreamStatus: null,
      },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it("does not infer an alias target from prices or canonical slug", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({
        data: {
          ...model,
          id: "~anthropic/claude-sonnet-latest",
          canonical_slug: "anthropic/claude-sonnet-5",
          pricing: { prompt: "0" },
          alias_target: { slug: "https://untrusted.invalid", name: "Wrong" },
        },
      }),
    );
    const response = await handleOpenRouterModelDetailRequest(
      "~anthropic",
      "claude-sonnet-latest",
      fetchImpl,
    );
    expect((await response.json()).data.alias.target).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe("modality and pricing facts", () => {
  it.each(["text", "embeddings", "audio", "speech", "transcription"])(
    "preserves %s output and declared billing fields without token-price inference",
    async (modality) => {
      const endpoint = {
        provider_name: "Fixture provider",
        pricing: { audio: "0.0001" },
        context_length: null,
      };
      const fetchImpl = vi.fn(async (input: RequestInfo | URL) =>
        Response.json(
          String(input).endsWith("/endpoints")
            ? { data: { endpoints: [endpoint] } }
            : {
                data: {
                  ...model,
                  architecture: {
                    input_modalities: ["text"],
                    output_modalities: [modality],
                  },
                  pricing: { audio: "0.0001" },
                },
              },
        ),
      );
      const response = await handleOpenRouterModelDetailRequest(
        "fixture",
        "model",
        fetchImpl,
      );
      const data = (await response.json()).data;
      expect(data.model.architecture.output_modalities).toEqual([modality]);
      expect(data.endpoints).toEqual([endpoint]);
      expect(data.model.pricing).not.toHaveProperty("prompt");
      expect(data).not.toHaveProperty("imageEndpoints");
    },
  );
  it("does not cache a temporary endpoint failure as a valid discovery result", async () => {
    const response = await handleOpenRouterModelDetailRequest(
      "deepgram",
      "aura-2",
      endpointFetch(new Response("", { status: 429 })),
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
