// @vitest-environment jsdom
import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { RequestLogTable } from "./request-log-table";
vi.mock("#/lib/i18n", () => ({
  useI18n: () => ({ locale: "en", t: (key: string) => key }),
}));
afterEach(cleanup);
it("groups only requests with real session identifiers and lets the user return to generations", () => {
  const base = {
    createdAt: "2026-09-13T10:00:00Z",
    model: "test-model",
    provider: "test-provider",
    statusCode: "200",
    apiKeyName: "Test",
    latencyMs: 0,
    totalTokens: 17,
    costMicroUsd: null,
  };
  render(
    <RequestLogTable
      rows={[
        { ...base, id: "1", generationId: "gen-1", sessionId: "session-1" },
        { ...base, id: "2", generationId: "gen-2", sessionId: "session-1" },
        { ...base, id: "3", generationId: "gen-3", sessionId: null },
      ]}
    />,
  );
  expect(screen.getAllByText("0 ms")).toHaveLength(3);
  expect(screen.getAllByText("activity.costUnknown")).toHaveLength(3);
  expect(screen.getAllByText("17")).toHaveLength(3);
  fireEvent.click(screen.getByRole("tab", { name: "requestLog.sessions" }));
  expect(screen.getByText("session-1")).toBeTruthy();
  expect(screen.getByText("2")).toBeTruthy();
  expect(screen.queryByText("gen-3")).toBeNull();
  fireEvent.click(screen.getByRole("tab", { name: "requestLog.generations" }));
  expect(screen.getByText("gen-3")).toBeTruthy();
});
