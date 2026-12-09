import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WheelRouter } from "../src/index.js";

const API_KEY_MARKER = "managed-key-validation-api-key-marker";
const HOSTILE_VALUE_MARKER = "managed-key-validation-hostile-value-marker";

type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>;

function validManagedKeyResponse() {
  return {
    data: {
      hash: "hash_validated_123",
      name: "Validated key",
      label: "Validated key",
      disabled: false,
      limit: 25,
      limit_remaining: 25,
      limit_reset: "monthly" as const,
      status: "active" as const,
      include_byok_in_limit: true,
      usage: 0,
      usage_daily: 0,
      usage_weekly: 0,
      usage_monthly: 0,
      byok_usage: 0,
      byok_usage_daily: 0,
      byok_usage_weekly: 0,
      byok_usage_monthly: 0,
      created_at: "2026-09-26T00:00:00.000Z",
      updated_at: "2026-09-26T00:00:00.000Z",
      creator_user_id: null,
      workspace_id: null,
    },
  };
}

function validCreateResponse() {
  return {
    ...validManagedKeyResponse(),
    key: "one-time-key-not-rendered-by-errors",
  };
}

function createClient(fetch: typeof globalThis.fetch): WheelRouter {
  return new WheelRouter({
    apiKey: API_KEY_MARKER,
    baseURL: "https://gateway.example/v1/",
    fetch,
  });
}

function invokeCreate(client: WheelRouter, body: unknown): Promise<unknown> {
  return Reflect.apply(client.keys.create, undefined, [body]);
}

function invokeUpdate(
  client: WheelRouter,
  id: unknown,
  body: unknown,
): Promise<unknown> {
  return Reflect.apply(client.keys.update, undefined, [id, body]);
}

async function caughtError(operation: () => Promise<unknown>) {
  try {
    await operation();
  } catch (error) {
    return error;
  }
  throw new Error("Expected operation to reject");
}

function renderedError(error: unknown): string {
  const stack = error instanceof Error ? (error.stack ?? "") : "";
  let serialized = "";
  try {
    serialized = JSON.stringify(error);
  } catch {
    serialized = "<unserializable>";
  }
  return `${String(error)}\n${stack}\n${serialized}`;
}

function denyInjectedFetch(): FetchMock {
  return vi.fn<typeof fetch>(() => {
    throw new Error("Injected fetch must not run for invalid input");
  });
}

let globalFetch: FetchMock;

beforeEach(() => {
  globalFetch = vi.fn<typeof fetch>(() => {
    throw new Error("Global fetch must not be used by managed-key tests");
  });
  vi.stubGlobal("fetch", globalFetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("managed-key request validation", () => {
  const invalidCreateRequests: Array<[string, unknown]> = [
    ["null body", null],
    ["array body", []],
    ["unknown field", { name: "Valid", secret: HOSTILE_VALUE_MARKER }],
    ["missing name", {}],
    ["wrong name type", { name: 42 }],
    ["blank creator id", { name: "Valid", creator_user_id: "" }],
    ["wrong creator id type", { name: "Valid", creator_user_id: 42 }],
    ["invalid expiry", { name: "Valid", expires_at: "not-a-date" }],
    ["wrong expiry type", { name: "Valid", expires_at: 42 }],
    ["wrong BYOK flag type", { name: "Valid", include_byok_in_limit: 1 }],
    ["negative limit", { name: "Valid", limit: -1 }],
    ["NaN limit", { name: "Valid", limit: Number.NaN }],
    ["infinite limit", { name: "Valid", limit: Number.POSITIVE_INFINITY }],
    ["invalid reset enum", { name: "Valid", limit_reset: "yearly" }],
    ["zero request rate", { name: "Valid", requestsPerMinute: 0 }],
    ["fractional request rate", { name: "Valid", requestsPerMinute: 1.5 }],
    ["infinite token rate", { name: "Valid", tokensPerMinute: Infinity }],
    ["negative monthly budget", { name: "Valid", monthlyBudgetUsd: -1 }],
    ["wrong allowed-models item", { name: "Valid", allowedModels: [42] }],
    ["wrong management flag", { name: "Valid", canManageKeys: "true" }],
    ["blank workspace id", { name: "Valid", workspace_id: "" }],
    ["malformed workspace id", { name: "Valid", workspace_id: "workspace" }],
    ["null numeric field", { name: "Valid", limit: null }],
  ];

  it.each(invalidCreateRequests)(
    "rejects create input with %s before any fetch",
    async (_label, body) => {
      const injectedFetch = denyInjectedFetch();
      const error = await caughtError(() =>
        invokeCreate(createClient(injectedFetch), body),
      );

      expect(error).toEqual(
        new TypeError("Invalid managed key create request."),
      );
      expect(renderedError(error)).not.toContain(HOSTILE_VALUE_MARKER);
      expect(renderedError(error)).not.toContain(API_KEY_MARKER);
      expect(injectedFetch).not.toHaveBeenCalled();
      expect(globalFetch).not.toHaveBeenCalled();
    },
  );

  const invalidUpdateRequests: Array<[string, unknown]> = [
    ["null body", null],
    ["array body", []],
    ["unknown field", { secret: HOSTILE_VALUE_MARKER }],
    ["overlong name", { name: "n".repeat(81) }],
    ["wrong allowed-models type", { allowedModels: "openai/gpt-4.1-mini" }],
    ["wrong allowed-models item", { allowedModels: [42] }],
    ["wrong management flag", { canManageKeys: 1 }],
    ["wrong disabled flag", { disabled: "false" }],
    ["invalid snake-case expiry", { expires_at: "tomorrow" }],
    ["invalid camel-case expiry", { expiresAt: "tomorrow" }],
    ["wrong camel-case BYOK flag", { includeByokUsageInLimits: 1 }],
    ["wrong snake-case BYOK flag", { include_byok_in_limit: 1 }],
    ["negative limit", { limit: -1 }],
    ["NaN monthly budget", { monthlyBudgetUsd: Number.NaN }],
    ["infinite monthly budget", { monthlyBudgetUsd: Infinity }],
    ["invalid reset enum", { limit_reset: "annually" }],
    ["zero request rate", { requestsPerMinute: 0 }],
    ["fractional request rate", { requestsPerMinute: 1.5 }],
    ["negative token rate", { tokensPerMinute: -1 }],
    ["blank workspace id", { workspace_id: "" }],
    ["malformed workspace id", { workspace_id: "workspace" }],
    ["null boolean", { disabled: null }],
  ];

  it.each(invalidUpdateRequests)(
    "rejects update input with %s before any fetch",
    async (_label, body) => {
      const injectedFetch = denyInjectedFetch();
      const error = await caughtError(() =>
        invokeUpdate(createClient(injectedFetch), "hash_validated_123", body),
      );

      expect(error).toEqual(
        new TypeError("Invalid managed key update request."),
      );
      expect(renderedError(error)).not.toContain(HOSTILE_VALUE_MARKER);
      expect(renderedError(error)).not.toContain(API_KEY_MARKER);
      expect(injectedFetch).not.toHaveBeenCalled();
      expect(globalFetch).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["create", "name"],
    ["update", "disabled"],
  ])(
    "normalizes hostile %s getters to a fixed safe TypeError",
    async (kind, key) => {
      const injectedFetch = denyInjectedFetch();
      const body = Object.defineProperty({}, key, {
        enumerable: true,
        get() {
          throw new Error(HOSTILE_VALUE_MARKER);
        },
      });
      const error = await caughtError(() =>
        kind === "create"
          ? invokeCreate(createClient(injectedFetch), body)
          : invokeUpdate(
              createClient(injectedFetch),
              "hash_validated_123",
              body,
            ),
      );

      expect(error).toEqual(
        new TypeError(
          kind === "create"
            ? "Invalid managed key create request."
            : "Invalid managed key update request.",
        ),
      );
      expect(renderedError(error)).not.toContain(HOSTILE_VALUE_MARKER);
      expect(injectedFetch).not.toHaveBeenCalled();
      expect(globalFetch).not.toHaveBeenCalled();
    },
  );

  it.each(["create", "update"])(
    "rejects a %s object with a custom prototype before fetching",
    async (kind) => {
      const injectedFetch = denyInjectedFetch();
      const prototype = { inherited: HOSTILE_VALUE_MARKER };
      const body = Object.assign(
        Object.create(prototype),
        kind === "create" ? { name: "Valid" } : { disabled: false },
      );
      const error = await caughtError(() =>
        kind === "create"
          ? invokeCreate(createClient(injectedFetch), body)
          : invokeUpdate(
              createClient(injectedFetch),
              "hash_validated_123",
              body,
            ),
      );

      expect(error).toEqual(
        new TypeError(
          kind === "create"
            ? "Invalid managed key create request."
            : "Invalid managed key update request.",
        ),
      );
      expect(renderedError(error)).not.toContain(HOSTILE_VALUE_MARKER);
      expect(injectedFetch).not.toHaveBeenCalled();
      expect(globalFetch).not.toHaveBeenCalled();
    },
  );

  it("accepts documented create aliases and nullable fields", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json(validCreateResponse(), { status: 201 }),
    );
    const body = {
      name: "Alias create",
      creator_user_id: null,
      expires_at: null,
      allowedModels: ["openai/gpt-4.1-mini"],
      canManageKeys: false,
      include_byok_in_limit: true,
      include_byok_usage_in_limits: false,
      limit: 0,
      limit_reset: "daily",
      monthlyBudgetUsd: 0,
      requestsPerMinute: 1,
      tokensPerMinute: 1,
      workspace_id: "123e4567-e89b-12d3-a456-426614174000",
    };

    await expect(invokeCreate(createClient(fetch), body)).resolves.toEqual(
      validCreateResponse(),
    );
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toStrictEqual(
      body,
    );
    expect(globalFetch).not.toHaveBeenCalled();
  });

  it("accepts documented update aliases and nullable fields", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json(validManagedKeyResponse()),
    );
    const body = {
      allowedModels: ["openai/gpt-4.1-mini"],
      canManageKeys: false,
      disabled: false,
      expires_at: null,
      expiresAt: null,
      includeByokUsageInLimits: true,
      include_byok_in_limit: false,
      limit: 0,
      limit_reset: "monthly",
      monthlyBudgetUsd: 0,
      name: "Alias update",
      requestsPerMinute: 1,
      tokensPerMinute: 1,
      workspace_id: null,
    };

    await expect(
      invokeUpdate(createClient(fetch), "hash_validated_123", body),
    ).resolves.toEqual(validManagedKeyResponse());
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toStrictEqual(
      body,
    );
    expect(globalFetch).not.toHaveBeenCalled();
  });
});
