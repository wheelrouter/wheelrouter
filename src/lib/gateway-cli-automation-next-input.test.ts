import { describe, expect, it, vi } from "vitest";

import {
  GATEWAY_CLI_AUTOMATION_NEXT_INPUT_ENTRYPOINT_IDENTIFIERS,
  buildGatewayCliAutomationNextInputPath,
  fetchGatewayCliAutomationNextInput,
  formatGatewayCliAutomationNextInput,
  parseGatewayCliAutomationNextInputResponse,
} from "./gateway-cli-automation-next-input";

const mediaType = "application/vnd.ai-gateway.automation-next-input+json";

const entrypointHrefs = Object.fromEntries(
  GATEWAY_CLI_AUTOMATION_NEXT_INPUT_ENTRYPOINT_IDENTIFIERS.map((identifier) => [
    `${identifier}_href`,
    identifier === "support_page"
      ? "/support"
      : `/api/billing/support-tickets?format=${identifier.replaceAll("_", "-")}`,
  ]),
);

function workItem(rank: number, status: "ready" | "blocked") {
  return {
    rank,
    status,
    status_reason: `private ${status} reason`,
    category: "api_key_risk",
    item: "private work item prose",
    evidence_href: "/private/evidence",
    expected_output: "private expected output",
    operator_action: "private mutation instructions",
    owner_hint: "private owner identity",
    verification_command: "private command --secret value",
    required: true,
    can_execute_now: status === "ready",
  };
}

function response(overrides: Record<string, unknown> = {}) {
  const requiredWorkItems = Array.from(
    { length: 50 },
    (_, index) => `private requirement ${index + 1}`,
  );
  return {
    object: "billing_support_automation_next_input",
    automation_id: "openrouter",
    cadence: "FREQ=MINUTELY;INTERVAL=15",
    generated_at: "2026-09-25T12:00:00.000Z",
    account_user_id: "private-user-id",
    minimum_meaningful_items: 50,
    work_mode: "full_15_minute_product_slice",
    commercial_feature_focus:
      "api_key_risk_support_closeout_replay_audit_ticket_export",
    priority_queue: { identity: "private", evidence: "secret" },
    next_action: "private mutation instructions",
    next_full_slice: "private arbitrary prose",
    next_entrypoint_href: "/api/billing/private",
    entrypoints: { ...entrypointHrefs },
    work_item_summary: {
      total_items: 50,
      ready_items: 1,
      blocked_items: 1,
      done_items: 48,
      minimum_meaningful_items: 50,
    },
    required_work_items: requiredWorkItems,
    ready_work_items: [workItem(1, "ready")],
    blocked_work_items: [workItem(2, "blocked")],
    task_queue: [{ rank: 1, raw_ticket: "private ticket evidence" }],
    verification: {
      commands: ["private command --token secret"],
      expected_signal: "private verification prose",
    },
    risks: ["private arbitrary risk prose"],
    next_candidate_slices: [{ instruction: "private mutation instruction" }],
    structured_handoff: "private handoff prose",
    ...overrides,
  };
}

function vendorResponse(body: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("content-type", `${mediaType}; charset=utf-8`);
  return new Response(JSON.stringify(body), { ...init, headers });
}

describe("Gateway CLI automation next input", () => {
  it("uses only the fixed default-filter read-only path", () => {
    expect(buildGatewayCliAutomationNextInputPath()).toBe(
      "/api/billing/support-tickets?format=next-input",
    );
  });

  it("strictly validates the route contract and returns only safe counts and identifiers", () => {
    const result = parseGatewayCliAutomationNextInputResponse(response());

    expect(result).toEqual({
      entrypoint_identifiers:
        GATEWAY_CLI_AUTOMATION_NEXT_INPUT_ENTRYPOINT_IDENTIFIERS,
      object: "billing_support_automation_next_input.summary",
      queue_counts: {
        blocked_items: 1,
        done_items: 48,
        priority_queues: 1,
        ready_items: 1,
        required_work_items: 50,
        task_queues: 1,
        total_items: 50,
      },
      scheduling: {
        automation_id: "openrouter",
        cadence: "FREQ=MINUTELY;INTERVAL=15",
        generated_at: "2026-09-25T12:00:00.000Z",
        minimum_meaningful_items: 50,
        work_mode: "full_15_minute_product_slice",
      },
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.entrypoint_identifiers)).toBe(true);
    expect(Object.isFrozen(result.queue_counts)).toBe(true);
    expect(Object.isFrozen(result.scheduling)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /account|command|evidence|href|identity|instruction|private|secret|token/i,
    );
  });

  it("sends one authenticated GET with no non-default filters", async () => {
    const apiKey = "management-key-must-not-leak";
    const fetchImpl = vi.fn(
      async (_url: string | URL | Request, _init?: RequestInit) =>
        vendorResponse(response()),
    );
    const result = await fetchGatewayCliAutomationNextInput({
      apiKey,
      baseUrl: "https://gateway.example/v1",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(fetchImpl).toHaveBeenCalledOnce();
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe(
      "https://gateway.example/api/billing/support-tickets?format=next-input",
    );
    expect(init).toMatchObject({
      cache: "no-store",
      credentials: "omit",
      method: "GET",
      redirect: "error",
      referrerPolicy: "no-referrer",
    });
    const headers = new Headers(init?.headers);
    expect(headers.get("accept")).toBe(mediaType);
    expect(headers.get("authorization")).toBe(`Bearer ${apiKey}`);
    expect(JSON.stringify(result)).not.toContain(apiKey);
  });

  it("formats only fixed labels and the safe projection", () => {
    const result = parseGatewayCliAutomationNextInputResponse(response());
    expect(formatGatewayCliAutomationNextInput(result)).toBe(
      "Automation next input\n" +
        "Generated: 2026-09-25T12:00:00.000Z\n" +
        "Cadence: FREQ=MINUTELY;INTERVAL=15\n" +
        "Work items: 50 total, 1 ready, 1 blocked, 48 done\n" +
        "Queues: 1 priority, 1 task\n" +
        "Entrypoints: 37",
    );
    expect(() => formatGatewayCliAutomationNextInput({ ...result })).toThrow(
      "Invalid automation next-input response",
    );
  });

  it.each([
    null,
    {},
    response({ object: "billing_support_automation_next_input.v2" }),
    response({ account_user_id: "private\nidentity" }),
    response({ generated_at: "2026-02-30T12:00:00.000Z" }),
    response({ minimum_meaningful_items: 49 }),
    response({ unknown_contract_field: true }),
    response({
      entrypoints: { ...entrypointHrefs, raw_ticket_href: "/private" },
    }),
    response({ required_work_items: [] }),
    response({ task_queue: [{ rank: 2 }] }),
  ])("rejects malformed or drifted envelopes %#", (input) => {
    expect(() => parseGatewayCliAutomationNextInputResponse(input)).toThrow(
      "Invalid automation next-input response",
    );
  });

  it("rejects inconsistent counts and work-item states", () => {
    const invalidCounts = response();
    (invalidCounts.work_item_summary as Record<string, unknown>).ready_items =
      2;
    expect(() =>
      parseGatewayCliAutomationNextInputResponse(invalidCounts),
    ).toThrow("Invalid automation next-input response");

    const invalidState = response();
    (
      invalidState.ready_work_items as Array<Record<string, unknown>>
    )[0].can_execute_now = false;
    expect(() =>
      parseGatewayCliAutomationNextInputResponse(invalidState),
    ).toThrow("Invalid automation next-input response");
  });

  it("rejects accessors and proxies without invoking hostile code", () => {
    let calls = 0;
    const accessorInput = response();
    Object.defineProperty(accessorInput, "raw_secret", {
      enumerable: true,
      get() {
        calls += 1;
        return "private";
      },
    });
    expect(() =>
      parseGatewayCliAutomationNextInputResponse(accessorInput),
    ).toThrow("Invalid automation next-input response");

    const target = response();
    const proxy = new Proxy(target, {
      ownKeys() {
        calls += 1;
        return Reflect.ownKeys(target);
      },
    });
    expect(() => parseGatewayCliAutomationNextInputResponse(proxy)).toThrow(
      "Invalid automation next-input response",
    );
    expect(calls).toBe(0);
  });

  it("uses fixed errors and never reads unsuccessful response bodies", async () => {
    const text = vi.fn(async () => "private upstream ticket evidence");
    const fetchImpl = vi.fn(async () => ({ ok: false, text }));
    const promise = fetchGatewayCliAutomationNextInput({
      apiKey: "management-key",
      baseUrl: "https://gateway.example",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    await expect(promise).rejects.toMatchObject({
      code: "gateway_response_error",
    });
    expect(text).not.toHaveBeenCalled();
    await expect(promise).rejects.not.toThrow(/private|evidence/i);
  });

  it("fails closed for media type, body bounds, JSON, and configuration", async () => {
    const cases = [
      {
        code: "invalid_gateway_response",
        fetchImpl: vi.fn(async () => Response.json(response())),
      },
      {
        code: "response_too_large",
        fetchImpl: vi.fn(async () =>
          vendorResponse(response(), {
            headers: { "content-length": "1048577" },
          }),
        ),
      },
      {
        code: "invalid_gateway_response",
        fetchImpl: vi.fn(
          async () =>
            new Response("not json", {
              headers: { "content-type": mediaType },
            }),
        ),
      },
    ];

    for (const item of cases) {
      await expect(
        fetchGatewayCliAutomationNextInput({
          apiKey: "management-key",
          baseUrl: "https://gateway.example",
          fetchImpl: item.fetchImpl as unknown as typeof fetch,
        }),
      ).rejects.toMatchObject({ code: item.code });
    }

    await expect(
      fetchGatewayCliAutomationNextInput({
        apiKey: "management-key",
        baseUrl: "http://gateway.example",
        fetchImpl: vi.fn() as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: "invalid_client_config" });
  });
});
