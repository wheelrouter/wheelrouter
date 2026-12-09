import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("#/db", () => ({
  db: {
    insert: vi.fn(),
  },
}));

vi.mock("#/lib/session.server", () => ({ readCurrentSession: vi.fn() }));

import {
  logUsageEvent,
  type LogUsageEventInput,
} from "#/lib/usage.server";

const POSTGRES_INTEGER_MAX = 2_147_483_647;

const values = vi.fn();
const insert = vi.fn(() => ({ values }));
const database = { insert };

function usageInput(
  overrides: Partial<LogUsageEventInput> = {},
): LogUsageEventInput {
  return {
    id: "generation-guardrail-audit",
    userId: "user-guardrail-audit",
    model: "openai/gpt-4.1-mini",
    provider: "openai",
    statusCode: 200,
    ...overrides,
  };
}

async function logWithAuditCounts(
  guardrailFlagCount: number | undefined,
  guardrailRedactionCount: number | undefined,
) {
  const input = {
    ...usageInput(),
    guardrailFlagCount,
    guardrailRedactionCount,
  };

  return logUsageEvent(input, database as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  values.mockResolvedValue(undefined);
});

describe("durable aggregate guardrail audit counts", () => {
  it("persists zero defaults when audit counts are omitted", async () => {
    await logUsageEvent(usageInput(), database as never);

    expect(values).toHaveBeenCalledWith(
      expect.objectContaining({
        guardrailFlagCount: 0,
        guardrailRedactionCount: 0,
      }),
    );
  });

  it.each([
    { guardrailFlagCount: 0, guardrailRedactionCount: 0 },
    { guardrailFlagCount: 3, guardrailRedactionCount: 7 },
    {
      guardrailFlagCount: POSTGRES_INTEGER_MAX,
      guardrailRedactionCount: POSTGRES_INTEGER_MAX,
    },
  ])("persists bounded nonnegative integer counts: %j", async (counts) => {
    await logWithAuditCounts(
      counts.guardrailFlagCount,
      counts.guardrailRedactionCount,
    );

    expect(values).toHaveBeenCalledWith(expect.objectContaining(counts));
  });

  it.each([
    ["guardrailFlagCount", -1],
    ["guardrailFlagCount", 1.5],
    ["guardrailFlagCount", POSTGRES_INTEGER_MAX + 1],
    ["guardrailRedactionCount", -1],
    ["guardrailRedactionCount", 1.5],
    ["guardrailRedactionCount", POSTGRES_INTEGER_MAX + 1],
  ] as const)("rejects invalid %s=%s before insert", async (field, invalid) => {
    const counts = {
      guardrailFlagCount: 0,
      guardrailRedactionCount: 0,
      [field]: invalid,
    };

    await expect(
      logWithAuditCounts(
        counts.guardrailFlagCount,
        counts.guardrailRedactionCount,
      ),
    ).rejects.toThrow();
    expect(insert).not.toHaveBeenCalled();
    expect(values).not.toHaveBeenCalled();
  });

  it("serializes aggregate counts without sensitive guardrail evidence", async () => {
    const sensitiveEvidence = {
      prompt: "PRIVATE PROMPT SENTINEL",
      match: "PRIVATE MATCH SENTINEL",
      matches: ["PRIVATE MATCHES SENTINEL"],
      pattern: "PRIVATE PATTERN SENTINEL",
      patterns: ["PRIVATE PATTERNS SENTINEL"],
      label: "PRIVATE LABEL SENTINEL",
      labels: ["PRIVATE LABELS SENTINEL"],
      rawError: "PRIVATE RAW ERROR SENTINEL",
      raw_error: "PRIVATE RAW_ERROR SENTINEL",
    };
    const input = {
      ...usageInput(),
      guardrailFlagCount: 2,
      guardrailRedactionCount: 1,
      ...sensitiveEvidence,
    };

    await logUsageEvent(input, database as never);

    const serializedInsert = JSON.stringify(values.mock.calls[0]?.[0]);
    const forbiddenKeys = [
      "prompt",
      "match",
      "matches",
      "pattern",
      "patterns",
      "label",
      "labels",
      "rawError",
      "raw_error",
    ];

    expect(JSON.parse(serializedInsert)).toEqual(
      expect.objectContaining({
        guardrailFlagCount: 2,
        guardrailRedactionCount: 1,
      }),
    );
    for (const key of forbiddenKeys) {
      expect(serializedInsert).not.toContain(`"${key}"`);
    }
    for (const value of Object.values(sensitiveEvidence).flat()) {
      expect(serializedInsert).not.toContain(value);
    }
  });
});
