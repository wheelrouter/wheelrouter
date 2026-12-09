import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "../..");
const script = join(root, "scripts/simulate-off-session-auto-top-up.ts");
const tsx = join(root, "node_modules/tsx/dist/cli.mjs");

const expectedResult = {
  schema: "ai_gateway.billing_auto_top_up_simulation.v1",
  stage: "accepted_offline",
  simulated: true,
  environment: "test_fixture",
  stripe_requests: 0,
  database_writes: 0,
  threshold_crossings: 1,
  order_count: 1,
  payment_intent_count: 1,
  ledger_grant_count: 1,
  concurrent_request_count: 3,
  replay_request_count: 2,
  concurrency_converged: true,
  replay_converged: true,
  captured_then_credit_recovery: true,
  final_balance_micro_usd: 30_000_000,
};

describe("offline auto top-up simulation CLI", () => {
  it.each([{ arguments_: [] }, { arguments_: ["--json"] }])(
    "returns the deterministic accepted-offline result for arguments $arguments_",
    ({ arguments_ }) => {
      const result = run(arguments_);

      expect(result.error).toBeUndefined();
      expect(result.signal).toBeNull();
      expect(result.status).toBe(0);
      expect(result.stderr).toBe("");
      expect(JSON.parse(result.stdout)).toEqual(expectedResult);
    },
  );

  it("rejects unknown arguments without running a simulation", () => {
    const result = run(["--unknown"]);

    expect(result.error).toBeUndefined();
    expect(result.signal).toBeNull();
    expect(result.status).not.toBe(0);
    expect(result.stdout).toBe("");
  });

  it("keeps the CLI source independent of external operations and secrets", () => {
    const source = readFileSync(script, "utf8");

    expect(source).not.toMatch(/\bprocess\.env\b/);
    expect(source).not.toMatch(/\bfetch\s*\(/);
    expect(source).not.toMatch(/\bstripe\b/i);
    expect(source).not.toMatch(/(?:^|["'])node:(?:fs|child_process)(?:["']|$)/m);
    expect(source).not.toMatch(/(?:^|["'])(?:#\/db|\.\.\/src\/db|\.\.\/db)(?:\/|["'])/m);
    expect(source).not.toMatch(/\b(?:database_url|secret|credential|api[_-]?key)\b/i);
  });
});

function run(arguments_: string[]) {
  return spawnSync(process.execPath, [tsx, script, ...arguments_], {
    cwd: root,
    encoding: "utf8",
    env: Object.freeze({
      HOME: "/nonexistent/offline-simulation-home",
      PATH: process.env.PATH,
    }),
  });
}
