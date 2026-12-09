import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
const mocks = vi.hoisted(() => {
  const chain = {
    from: vi.fn(),
    where: vi.fn(),
    groupBy: vi.fn(),
    orderBy: vi.fn(),
    limit: vi.fn(),
  };
  for (const key of ["from", "where", "groupBy", "orderBy"] as const)
    chain[key].mockReturnValue(chain);
  return {
    chain,
    select: vi.fn((_fields: Record<string, unknown>) => chain),
    session: vi.fn(),
    role: vi.fn(),
    workspaces: vi.fn(),
  };
});
vi.mock("#/db", () => ({ db: { select: mocks.select } }));
vi.mock("#/lib/session.server", () => ({ readCurrentSession: mocks.session }));
vi.mock("#/lib/workspaces.server", () => ({
  resolveWorkspaceRoleForUser: mocks.role,
  listOpenRouterWorkspacesForUser: mocks.workspaces,
}));
import { handleCostHistoryRequest } from "./cost-simulator.server";
const request = (query = "") =>
  new Request(`http://localhost/api/labs/cost-history${query}`);
beforeEach(() => {
  vi.clearAllMocks();
  mocks.session.mockResolvedValue({ user: { id: "user-a" } });
  mocks.role.mockResolvedValue({ workspaceId: "workspace-a", role: "member" });
  mocks.workspaces.mockResolvedValue({
    data: [
      { id: "workspace-a", name: "Work", privateField: "must-not-return" },
    ],
  });
  mocks.chain.limit.mockResolvedValue([]);
});
describe("Cost Simulator history scope", () => {
  it("requires a session before reading workspaces or history", async () => {
    mocks.session.mockResolvedValue(null);
    const response = await handleCostHistoryRequest(
      request("?workspace=workspace-a&model=fixture/text"),
    );
    expect(response.status).toBe(401);
    expect(mocks.select).not.toHaveBeenCalled();
    expect(mocks.role).not.toHaveBeenCalled();
  });
  it("rejects an inaccessible workspace before querying history", async () => {
    mocks.role.mockResolvedValue(null);
    expect(
      (
        await handleCostHistoryRequest(
          request("?workspace=other&model=fixture/text"),
        )
      ).status,
    ).toBe(404);
    expect(mocks.role).toHaveBeenCalledWith("user-a", "other");
    expect(mocks.select).not.toHaveBeenCalled();
  });
  it("returns only workspace display facts without caching private data", async () => {
    const response = await handleCostHistoryRequest(request());
    expect(await response.json()).toEqual({
      workspaces: [{ id: "workspace-a", name: "Work" }],
    });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
  it("filters user, immutable workspace, and exact model before the latest-100 bound", async () => {
    const response = await handleCostHistoryRequest(
      request("?workspace=workspace-a&model=fixture/text"),
    );
    const query = new PgDialect().sqlToQuery(
      mocks.chain.where.mock.calls[0][0],
    );
    expect(query.params).toEqual(["user-a", "workspace-a", "fixture/text"]);
    expect(query.sql).toContain('"usage_event"."model" =');
    expect(mocks.chain.limit).toHaveBeenCalledWith(100);
    expect(mocks.chain.groupBy).not.toHaveBeenCalled();
    expect(Object.keys(mocks.select.mock.calls[0][0])).toEqual([
      "apiType",
      "promptTokens",
      "completionTokens",
      "cachedTokens",
      "cacheWriteTokens",
      "responseCached",
      "costMicroUsd",
    ]);
    expect(await response.json()).toEqual({
      workspaceId: "workspace-a",
      model: "fixture/text",
      rows: [],
    });
  });
  it("queries recent source models separately from sampled generations", async () => {
    mocks.chain.limit.mockResolvedValue([{ model: "fixture/text" }]);
    const response = await handleCostHistoryRequest(
      request("?workspace=workspace-a"),
    );
    expect(mocks.chain.groupBy).toHaveBeenCalledOnce();
    expect(
      new PgDialect().sqlToQuery(mocks.chain.where.mock.calls[0][0]).params,
    ).toEqual(["user-a", "workspace-a"]);
    expect(await response.json()).toEqual({
      workspaceId: "workspace-a",
      models: ["fixture/text"],
    });
  });
});
