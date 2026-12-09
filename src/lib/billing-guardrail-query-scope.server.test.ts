import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { buildBillingGuardrailRejectionWhere } from "./credits.server";

const dialect = new PgDialect();
const since = new Date("2026-08-22T00:00:00.000Z");

afterEach(() => vi.unstubAllEnvs());

describe("billing guardrail rejection ledger scope", () => {
  it("keeps legacy support aggregates out of native ledgers", () => {
    vi.stubEnv("SUB2API_MANAGED_ENABLED", "false");

    const query = dialect.sqlToQuery(
      buildBillingGuardrailRejectionWhere("owner", since),
    );

    expect(query.params).toEqual(
      expect.arrayContaining(["owner", since.toISOString()]),
    );
    expect(query.sql).toContain('"user_id" =');
    expect(query.sql).toContain('"native_instance_id" is null');
    expect(query.sql).toContain('"native_environment" is null');
    expect(query.sql).toContain('"native_origin" is null');
  });

  it("binds Dashboard and Support aggregates to the active native ledger", () => {
    vi.stubEnv("SUB2API_MANAGED_ENABLED", "true");
    vi.stubEnv("SUB2API_MANAGED_ENVIRONMENT", "test");
    vi.stubEnv("SUB2API_MANAGED_INSTANCE_ID", "sandbox-guardrails");
    vi.stubEnv(
      "SUB2API_MANAGED_API_BASE_URL",
      "http://127.0.0.1:8091/api/v1",
    );
    vi.stubEnv("SUB2API_MANAGED_ADMIN_KEY", "synthetic-test-only");
    vi.stubEnv(
      "SUB2API_MANAGED_SECRET",
      "synthetic-test-secret-not-a-real-key-123",
    );
    vi.stubEnv("SUB2API_MANAGED_GROUP_ID", "1");
    vi.stubEnv("SUB2API_MANAGED_MAX_REQUEST_COST_MICRO_USD", "1000000");
    vi.stubEnv("SUB2API_MANAGED_SANDBOX", "isolated");

    const query = dialect.sqlToQuery(
      buildBillingGuardrailRejectionWhere("owner", since),
    );

    expect(query.params).toEqual(
      expect.arrayContaining([
        "owner",
        since.toISOString(),
        "sandbox-guardrails",
        "test",
        "http://127.0.0.1:8091",
      ]),
    );
    for (const field of [
      "user_id",
      "native_instance_id",
      "native_environment",
      "native_origin",
    ]) {
      expect(query.sql).toContain(`"${field}" =`);
    }
  });
});
