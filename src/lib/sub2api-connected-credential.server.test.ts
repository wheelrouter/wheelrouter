import { describe, expect, it, vi } from "vitest";

import { resolveConnectedSub2ApiCredential } from "./sub2api-connected-credential.server";

const request = new Request(
  "http://localhost:3000/api/product/inference/chat/completions",
  {
    method: "POST",
    headers: { cookie: "agw_core_session=encrypted" },
  },
);

const localSession = {
  user: { id: "local-user", email: "preview@example.invalid", name: "Preview" },
};

const coreUser = {
  id: 41,
  email: "preview@example.invalid",
  username: "preview",
  role: "user" as const,
  balance: 12.5,
  concurrency: 5,
  status: "active" as const,
  allowedGroups: [7],
};

describe("connected sub2api credential", () => {
  it("returns the linked user active key for the requested provider without exposing it to a response", async () => {
    const listAvailableGroups = vi.fn(async () => [
      { id: 7, name: "OpenAI default", platform: "openai", status: "active" },
      {
        id: 8,
        name: "Anthropic default",
        platform: "anthropic",
        status: "active",
      },
    ]);
    const listKeys = vi.fn(async () => [
      {
        id: 91,
        userId: 41,
        key: "sk-private-preview",
        name: "__wheelrouter_openai__",
        groupId: 7,
        status: "active",
      },
    ]);

    const result = await resolveConnectedSub2ApiCredential(request, "openai", {
      readLocalSession: async () => localSession,
      findLink: async () => ({
        coreUserId: 41,
        coreEmailSnapshot: "preview@example.invalid",
      }),
      resolveCoreSession: async () => ({
        ok: true,
        session: {
          user: coreUser,
          listAvailableGroups,
          listKeys,
          createKey: vi.fn(),
        },
      }),
    });

    expect(result).toEqual({
      ok: true,
      credential: {
        apiKey: "sk-private-preview",
        coreUserId: 41,
        groupId: 7,
        id: "sub2api:91",
        label: "WheelRouter · OpenAI default",
        provider: "openai",
      },
    });
    expect(listAvailableGroups).toHaveBeenCalledOnce();
    expect(listKeys).toHaveBeenCalledWith({
      groupId: 7,
      name: "__wheelrouter_openai__",
      status: "active",
    });
  });

  it("fails closed when the active core session differs from the stored link", async () => {
    const listAvailableGroups = vi.fn();

    const result = await resolveConnectedSub2ApiCredential(request, "openai", {
      readLocalSession: async () => localSession,
      findLink: async () => ({
        coreUserId: 99,
        coreEmailSnapshot: "preview@example.invalid",
      }),
      resolveCoreSession: async () => ({
        ok: true,
        session: {
          user: coreUser,
          listAvailableGroups,
          listKeys: vi.fn(),
          createKey: vi.fn(),
        },
      }),
    });

    expect(result).toMatchObject({
      ok: false,
      response: expect.objectContaining({ status: 409 }),
    });
    expect(listAvailableGroups).not.toHaveBeenCalled();
  });

  it("creates one provider-scoped key when the linked user has none", async () => {
    const createKey = vi.fn(async () => ({
      id: 92,
      userId: 41,
      key: "sk-new-preview",
      name: "__wheelrouter_anthropic__",
      groupId: 8,
      status: "active",
    }));

    const result = await resolveConnectedSub2ApiCredential(
      request,
      "anthropic",
      {
        readLocalSession: async () => localSession,
        findLink: async () => ({
          coreUserId: 41,
          coreEmailSnapshot: "preview@example.invalid",
        }),
        resolveCoreSession: async () => ({
          ok: true,
          session: {
            user: coreUser,
            listAvailableGroups: async () => [
              {
                id: 8,
                name: "Anthropic default",
                platform: "anthropic",
                status: "active",
              },
            ],
            listKeys: async () => [],
            createKey,
          },
        }),
      },
    );

    expect(createKey).toHaveBeenCalledWith({
      groupId: 8,
      name: "__wheelrouter_anthropic__",
    });
    expect(result).toEqual({
      ok: true,
      credential: {
        apiKey: "sk-new-preview",
        coreUserId: 41,
        groupId: 8,
        id: "sub2api:92",
        label: "WheelRouter · Anthropic default",
        provider: "anthropic",
      },
    });
  });

  it("rejects a newly created key outside the linked user scope", async () => {
    const result = await resolveConnectedSub2ApiCredential(request, "openai", {
      readLocalSession: async () => localSession,
      findLink: async () => ({
        coreUserId: 41,
        coreEmailSnapshot: "preview@example.invalid",
      }),
      resolveCoreSession: async () => ({
        ok: true,
        session: {
          user: coreUser,
          listAvailableGroups: async () => [
            {
              id: 7,
              name: "OpenAI default",
              platform: "openai",
              status: "active",
            },
          ],
          listKeys: async () => [],
          createKey: async () => ({
            id: 93,
            userId: 99,
            key: "sk-wrong-owner",
            name: "__wheelrouter_openai__",
            groupId: 7,
            status: "active",
          }),
        },
      }),
    });

    expect(result).toMatchObject({
      ok: false,
      response: expect.objectContaining({ status: 502 }),
    });
    if (!result.ok) {
      expect(await result.response.json()).toMatchObject({
        code: "core_key_ownership_mismatch",
      });
    }
  });
});
