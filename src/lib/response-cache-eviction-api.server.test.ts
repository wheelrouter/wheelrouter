import { describe, expect, it, vi } from "vitest";

const routeBoundary = vi.hoisted(() => ({
  get: undefined as
    | undefined
    | ((input: { request: Request }) => Promise<Response>),
  post: undefined as
    | undefined
    | ((input: { request: Request }) => Promise<Response>),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute:
    () =>
    (options: {
      server: {
        handlers: {
          GET: NonNullable<typeof routeBoundary.get>;
          POST: NonNullable<typeof routeBoundary.post>;
        };
      };
    }) => {
      routeBoundary.get = options.server.handlers.GET;
      routeBoundary.post = options.server.handlers.POST;
      return options;
    },
}));

import {
  handleResponseCacheEvictionRequest,
  type ResponseCacheEvictionApiDependencies,
} from "./response-cache-eviction-api.server";

import "#/routes/api/internal/response-cache-eviction";

const secret = "response-cache-eviction-secret-1234567890";
const config = { batchLimit: 25, enabled: true as const, secret };
const preview = {
  batch_full: false,
  batch_limit: 25,
  expired_entries: 3,
  object: "response_cache_eviction_preview" as const,
};
const receipt = {
  batch_full: false,
  batch_limit: 25,
  expired_entries: 3,
  object: "response_cache_eviction_receipt" as const,
};

function request(method = "POST", authorization = `Bearer ${secret}`) {
  return new Request(
    "https://gateway.example/api/internal/response-cache-eviction",
    {
      headers: authorization ? { authorization } : {},
      method,
    },
  );
}

function dependencies(
  overrides: Partial<ResponseCacheEvictionApiDependencies> = {},
): ResponseCacheEvictionApiDependencies {
  return {
    preview: vi.fn(async () => preview),
    readConfig: vi.fn(() => config),
    run: vi.fn(async () => receipt),
    ...overrides,
  };
}

describe("response cache eviction API", () => {
  it("is unreachable when disabled and fails closed for invalid configuration", async () => {
    const run = vi.fn(async () => receipt);
    const disabled = await handleResponseCacheEvictionRequest(
      request(),
      dependencies({ readConfig: () => ({ enabled: false }), run }),
    );
    expect(disabled.status).toBe(404);

    const invalid = await handleResponseCacheEvictionRequest(
      request(),
      dependencies({
        readConfig: () => {
          throw new Error("private config detail");
        },
        run,
      }),
    );
    expect(invalid.status).toBe(503);
    expect(await invalid.json()).toEqual({
      error: "response_cache_eviction_unavailable",
    });
    expect(run).not.toHaveBeenCalled();
  });

  it("requires an exact bearer secret and never invokes work on auth failure", async () => {
    const previewWork = vi.fn(async () => preview);
    const run = vi.fn(async () => receipt);

    for (const authorization of [
      "",
      secret,
      "Bearer wrong",
      `bearer ${secret}`,
    ]) {
      const response = await handleResponseCacheEvictionRequest(
        request("POST", authorization),
        dependencies({ preview: previewWork, run }),
      );
      expect(response.status).toBe(401);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }

    expect(previewWork).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it("previews aggregate counts without running deletion", async () => {
    const privatePreview = { ...preview, ids: ["private-entry-id"] };
    const previewWork = vi.fn(async () => privatePreview);
    const run = vi.fn(async () => receipt);
    const response = await handleResponseCacheEvictionRequest(
      request("GET"),
      dependencies({ preview: previewWork, run }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(previewWork).toHaveBeenCalledWith({ batchLimit: 25 });
    expect(run).not.toHaveBeenCalled();
    expect(await response.json()).toEqual(preview);
  });

  it("runs one batch and exposes aggregate receipt fields only", async () => {
    const privateReceipt = {
      ...receipt,
      errors: ["private"],
      ids: ["private-id"],
    };
    const run = vi.fn(async () => privateReceipt);
    const response = await handleResponseCacheEvictionRequest(
      request(),
      dependencies({ run }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(run).toHaveBeenCalledWith({ batchLimit: 25 });
    expect(await response.json()).toEqual(receipt);
  });

  it("returns a private 503 for runtime failures or invalid receipts", async () => {
    const failed = await handleResponseCacheEvictionRequest(
      request(),
      dependencies({
        run: async () => {
          throw new Error("private database detail");
        },
      }),
    );
    expect(failed.status).toBe(503);
    expect(await failed.json()).toEqual({
      error: "response_cache_eviction_failed",
    });

    const invalid = await handleResponseCacheEvictionRequest(
      request("GET"),
      dependencies({
        preview: async () => ({ ...preview, batch_limit: 24 }),
      }),
    );
    expect(invalid.status).toBe(503);
    expect(invalid.headers.get("cache-control")).toBe("private, no-store");
    expect(await invalid.json()).toEqual({
      error: "response_cache_eviction_failed",
    });
  });

  it("returns 405 for unsupported methods without reading config or running work", async () => {
    const deps = dependencies();
    const response = await handleResponseCacheEvictionRequest(
      request("DELETE"),
      deps,
    );
    expect(response.status).toBe(405);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ error: "method_not_allowed" });
    expect(deps.readConfig).not.toHaveBeenCalled();
    expect(deps.preview).not.toHaveBeenCalled();
    expect(deps.run).not.toHaveBeenCalled();
  });

  it("wires GET and POST through the internal route", async () => {
    const getResponse = await routeBoundary.get!({ request: request("GET") });
    const postResponse = await routeBoundary.post!({
      request: request("POST"),
    });

    expect(getResponse.status).toBe(404);
    expect(postResponse.status).toBe(404);
  });
});
