import { readFile } from "node:fs/promises";

import { describe, expect, it } from "vitest";

const serverFunctionModules = [
  "src/lib/billing.ts",
  "src/lib/credit-promo.ts",
] as const;

describe("TanStack Start server function validators", () => {
  it.each(serverFunctionModules)("uses the current validator API in %s", async (path) => {
    const source = await readFile(path, "utf8");

    expect(source).toContain(".validator(");
    expect(source).not.toContain(".inputValidator(");
  });
});
