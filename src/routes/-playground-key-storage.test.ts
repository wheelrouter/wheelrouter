import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const source = readFileSync(
  new URL("./playground.tsx", import.meta.url),
  "utf8",
);
const dashboardSource = readFileSync(
  new URL("./dashboard.tsx", import.meta.url),
  "utf8",
);

describe("Playground browser key boundary", () => {
  it("removes retired browser secrets without reading or persisting them", () => {
    expect(source).toContain(
      "window.localStorage.removeItem('ai-gateway-playground-key')",
    );
    expect(source).toContain(
      "window.sessionStorage.removeItem('ai-gateway-playground-key')",
    );
    expect(source).not.toContain(
      "window.sessionStorage.getItem('ai-gateway-playground-key')",
    );
    expect(source).not.toContain(
      "window.sessionStorage.setItem('ai-gateway-playground-key'",
    );
    expect(source).not.toContain(
      "window.localStorage.setItem('ai-gateway-playground-key'",
    );
    expect(dashboardSource).not.toContain("ai-gateway-playground-key");
  });

  it("uses the authenticated same-origin server path without a browser bearer key", () => {
    expect(source).toContain(
      "`/api/chat/completions?workspace_id=${encodeURIComponent(workspaceId)}`",
    );
    expect(source).toContain(": '/api/chat/completions'");
    expect(source).toContain("credentials: 'same-origin'");
    expect(source).not.toContain("authorization: `Bearer ${trimmedKey}`");
    expect(source).not.toContain("fetch('/v1/chat/completions'");
  });

  it("keeps multi-model quickstart Playground links in the active workspace", () => {
    expect(dashboardSource).toContain(
      "withWorkspaceId(\n                              card.actions.open_playground.href,\n                              activeWorkspaceId,\n                            )",
    );
  });
});
