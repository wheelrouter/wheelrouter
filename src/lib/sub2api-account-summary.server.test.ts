import { describe, expect, it, vi } from "vitest";

import { handleSub2ApiAccountSummaryRequest } from "./sub2api-account-summary.server";

const request = new Request(
  "http://localhost:3000/api/product/account/summary",
);
const localSession = {
  user: { id: "local-user", email: "person@example.com", name: "Person" },
};
const coreUser = {
  id: 41,
  email: "person@example.com",
  username: "person",
  role: "user" as const,
  balance: 12.5,
  concurrency: 5,
  status: "active" as const,
  allowedGroups: [1, 2],
};

describe("sub2api account summary", () => {
  it("requires the existing Better Auth session", async () => {
    const findLink = vi.fn();
    const response = await handleSub2ApiAccountSummaryRequest(request, {
      readLocalSession: async () => null,
      findLink,
    });

    expect(response.status).toBe(401);
    expect(findLink).not.toHaveBeenCalled();
  });

  it("reports an unlinked local user without consulting the core session", async () => {
    const resolveCoreSession = vi.fn();
    const response = await handleSub2ApiAccountSummaryRequest(request, {
      readLocalSession: async () => localSession,
      findLink: async () => null,
      resolveCoreSession,
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ connected: false });
    expect(resolveCoreSession).not.toHaveBeenCalled();
  });

  it("returns a bounded live projection for the linked core identity", async () => {
    const coreRequest = vi.fn(async (_path: string) => ({
      ok: true as const,
      data: [
        { id: 2, name: "OpenAI", platform: "openai", status: "active" },
        { id: 1, name: "Anthropic", platform: "anthropic", status: "active" },
        { id: 3, name: "Disabled", platform: "gemini", status: "disabled" },
      ],
    }));
    const response = await handleSub2ApiAccountSummaryRequest(request, {
      readLocalSession: async () => localSession,
      findLink: async () => ({
        coreUserId: 41,
        coreEmailSnapshot: "person@example.com",
      }),
      resolveCoreSession: async () => ({
        ok: true,
        user: coreUser,
        request: coreRequest,
      }),
      env: { SUB2API_CONNECTED_CHAT_ENABLED: "true" },
      now: () => new Date("2026-09-16T15:00:00Z"),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      connected: true,
      source: "sub2api",
      capturedAt: "2026-09-16T15:00:00.000Z",
      account: {
        id: 41,
        email: "person@example.com",
        status: "active",
        balance: 12.5,
        concurrency: 5,
        allowedGroups: [1, 2],
      },
      routing: {
        enabled: true,
        providers: ["anthropic", "openai"],
        status: "ready_for_controlled_test",
        supplierStatus: "requires_admin_verification",
      },
    });
    expect(coreRequest).toHaveBeenCalledWith("/groups/available");
  });

  it("rejects a core session belonging to a different linked identity", async () => {
    const response = await handleSub2ApiAccountSummaryRequest(request, {
      readLocalSession: async () => localSession,
      findLink: async () => ({
        coreUserId: 99,
        coreEmailSnapshot: "person@example.com",
      }),
      resolveCoreSession: async () => ({ ok: true, user: coreUser }),
    });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      code: "core_identity_mismatch",
    });
  });

  it("requires reauthentication when the linked core session has expired", async () => {
    const response = await handleSub2ApiAccountSummaryRequest(request, {
      readLocalSession: async () => localSession,
      findLink: async () => ({
        coreUserId: 41,
        coreEmailSnapshot: "person@example.com",
      }),
      resolveCoreSession: async () => ({
        ok: false,
        response: Response.json(
          { code: "core_auth_required" },
          {
            status: 401,
            headers: { "set-cookie": "agw_core_session=; Max-Age=0; Path=/" },
          },
        ),
      }),
    });

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: "core_auth_required" });
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
  });

  it("does not inspect routing resources for a disabled core account", async () => {
    const coreRequest = vi.fn();
    const response = await handleSub2ApiAccountSummaryRequest(request, {
      readLocalSession: async () => localSession,
      findLink: async () => ({
        coreUserId: 41,
        coreEmailSnapshot: "person@example.com",
      }),
      resolveCoreSession: async () => ({
        ok: true,
        user: { ...coreUser, status: "disabled" },
        request: coreRequest,
      }),
      env: { SUB2API_CONNECTED_CHAT_ENABLED: "true" },
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      routing: {
        enabled: true,
        providers: [],
        status: "account_disabled",
      },
    });
    expect(coreRequest).not.toHaveBeenCalled();
  });
});
