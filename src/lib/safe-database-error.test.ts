import { describe, expect, it } from "vitest";
import { safeDatabaseError } from "./safe-database-error";

describe("safe database log metadata", () => {
  it("discards SQL, request content, codes, stack and nested driver details", () => {
    const privateValue = "synthetic-private-content";
    const driverError = Object.assign(new Error(privateValue), {
      code: "23505",
      detail: privateValue,
      constraint: privateValue,
    });
    const error = Object.assign(
      new Error(`Failed query: ${privateValue}`, { cause: driverError }),
      {
        query: privateValue,
        params: [privateValue],
        stack: privateValue,
      },
    );
    expect(safeDatabaseError(error)).toEqual({
      category: "database_error",
      sqlState: "23505",
    });
    expect(JSON.stringify(safeDatabaseError(error))).not.toContain(
      privateValue,
    );
  });

  it("never logs arbitrary error codes or thrown strings", () => {
    expect(
      safeDatabaseError({ code: "synthetic-secret", message: "secret" }),
    ).toEqual({ category: "database_error" });
    expect(safeDatabaseError("synthetic-secret")).toEqual({
      category: "database_error",
    });
  });

  it("terminates for cyclic cause chains", () => {
    const cyclic: { cause?: unknown } = {};
    cyclic.cause = cyclic;
    expect(safeDatabaseError(cyclic)).toEqual({ category: "database_error" });
  });
});
