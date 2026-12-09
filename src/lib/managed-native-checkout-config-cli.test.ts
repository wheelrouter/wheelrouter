import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  inspectManagedNativeCheckoutReadiness,
  parseManagedNativeCheckoutReadinessArgs,
  runManagedNativeCheckoutReadiness,
  serializeManagedNativeCheckoutReadiness,
  shouldFailManagedNativeCheckoutReadiness,
} from "../../scripts/check-managed-native-checkout-config";

const root = resolve(import.meta.dirname, "../..");
const script = join(root, "scripts/check-managed-native-checkout-config.ts");
const tsx = join(root, "node_modules/tsx/dist/cli.mjs");
const acceptanceOne =
  "stripe:acceptance:test:native-checkout:v1:bcdefghijklmnopqrstuvwxyza";
const acceptanceTwo =
  "stripe:acceptance:test:saved-card-off-session:v1:abcdefghijklmnopqrstuvwxyz";
const stripeKey = "sk_test_sentinel_private_stripe_key";

describe("managed native Checkout readiness", () => {
  it("is importable and treats disabled configuration as advisory by default", () => {
    const result = inspectManagedNativeCheckoutReadiness({});
    expect(result).toMatchObject({
      status: "disabled", blocker: null, strict: false, ready: false,
      billingEnvironment: "test", nativeEnvironment: "not_configured",
    });
    expect(shouldFailManagedNativeCheckoutReadiness(result)).toBe(false);
  });

  it("supports strict and require-enabled aliases", () => {
    expect(parseManagedNativeCheckoutReadinessArgs(["--strict"])).toEqual({ requireEnabled: true });
    expect(parseManagedNativeCheckoutReadinessArgs(["--require-enabled"])).toEqual({ requireEnabled: true });
    expect(parseManagedNativeCheckoutReadinessArgs([])).toEqual({ requireEnabled: false });
    expect(parseManagedNativeCheckoutReadinessArgs(["--unknown"])).toBeNull();

    const result = runManagedNativeCheckoutReadiness(["--strict"], {});
    expect(result).toMatchObject({ status: "disabled", blocker: "not_enabled", strict: true });
    expect(shouldFailManagedNativeCheckoutReadiness(result)).toBe(true);
  });

  it("returns only safe readiness facts for valid enabled configuration", () => {
    const output = serializeManagedNativeCheckoutReadiness(
      inspectManagedNativeCheckoutReadiness(validEnvironment(), { requireEnabled: true }),
    );
    expect(output).toEqual({
      object: "managed_native_checkout_readiness",
      status: "ready",
      blocker: null,
      strict: true,
      enabled: true,
      ready: true,
      billing_environment: "test",
      native_environment: "test",
      managed_core_configured: true,
      native_checkout_acceptance_recorded: true,
      saved_card_acceptance_recorded: true,
      database_accessed: false,
      network_accessed: false,
      stripe_accessed: false,
    });
    expect(JSON.stringify(output)).not.toContain(acceptanceOne);
    expect(JSON.stringify(output)).not.toContain(acceptanceTwo);
  });

  it("maps invalid input to fixed blocker codes without reflection", () => {
    const results = [
      runManagedNativeCheckoutReadiness([], { MANAGED_NATIVE_CHECKOUT_ENABLED: "private-invalid-value" }),
      runManagedNativeCheckoutReadiness(["--private-invalid-argument"], {}),
      runManagedNativeCheckoutReadiness([], { BILLING_ENVIRONMENT: "private-invalid-environment" }),
    ];
    expect(results.map((result) => result.blocker)).toEqual([
      "invalid_configuration", "invalid_arguments", "invalid_billing_environment",
    ]);
    expect(JSON.stringify(results)).not.toContain("private-invalid");
  });
});

describe("managed native Checkout readiness CLI", () => {
  it("prints safe disabled JSON and exits successfully in advisory mode", () => {
    const result = run();
    expect(result.status).toBe(0);
    expect(readOutput(result)).toMatchObject({
      status: "disabled", blocker: null, enabled: false, ready: false,
    });
    expect(result.stderr).toBe("");
  });

  it.each(["--strict", "--require-enabled"])("fails disabled configuration in %s mode", (flag) => {
    const result = run({}, [flag]);
    expect(result.status).toBe(1);
    expect(readOutput(result)).toMatchObject({
      status: "disabled", blocker: "not_enabled", strict: true,
    });
    expect(result.stderr).toBe("");
  });

  it("never emits acceptance refs, Stripe keys, env values, or raw errors", () => {
    const rawValue = "sentinel-private-invalid-value";
    const result = run({
      BILLING_ENVIRONMENT: "test",
      MANAGED_NATIVE_CHECKOUT_ACCEPTANCE_REF: acceptanceOne,
      MANAGED_NATIVE_CHECKOUT_ENABLED: "true",
      MANAGED_SAVED_CARD_ACCEPTANCE_REF: acceptanceTwo,
      STRIPE_SECRET_KEY: stripeKey,
      SUB2API_MANAGED_ADMIN_KEY: rawValue,
      SUB2API_MANAGED_ENABLED: "true",
    }, ["--strict"]);
    expect(result.status).toBe(1);
    expect(readOutput(result)).toMatchObject({ status: "invalid", blocker: "invalid_configuration" });
    for (const forbidden of [acceptanceOne, acceptanceTwo, stripeKey, rawValue, "MANAGED_NATIVE_CHECKOUT_ENABLED requires"]) {
      expect(result.stdout).not.toContain(forbidden);
      expect(result.stderr).not.toContain(forbidden);
    }
  });

  it("prints only safe facts for enabled config without side effects", () => {
    const result = run(validEnvironment(), ["--require-enabled"]);
    expect(result.status).toBe(0);
    expect(readOutput(result)).toMatchObject({
      status: "ready", blocker: null, enabled: true, ready: true,
      billing_environment: "test", native_environment: "test",
      database_accessed: false, network_accessed: false, stripe_accessed: false,
    });
    for (const forbidden of [acceptanceOne, acceptanceTwo, stripeKey]) {
      expect(result.stdout).not.toContain(forbidden);
    }
    expect(result.stderr).toBe("");
  });

  it("rejects unknown arguments without reflecting them", () => {
    const argument = "--sentinel-private-argument";
    const result = run({}, [argument]);
    expect(result.status).toBe(1);
    expect(readOutput(result)).toMatchObject({ status: "invalid", blocker: "invalid_arguments" });
    expect(result.stdout).not.toContain(argument);
    expect(result.stderr).toBe("");
  });
});

function validEnvironment(): NodeJS.ProcessEnv {
  return {
    BILLING_ENVIRONMENT: "test",
    MANAGED_NATIVE_CHECKOUT_ACCEPTANCE_REF: acceptanceOne,
    MANAGED_NATIVE_CHECKOUT_ENABLED: "true",
    MANAGED_SAVED_CARD_ACCEPTANCE_REF: acceptanceTwo,
    STRIPE_SECRET_KEY: stripeKey,
    SUB2API_MANAGED_ADMIN_KEY: "sentinel-managed-admin-key",
    SUB2API_MANAGED_API_BASE_URL: "http://127.0.0.1:8091/api/v1",
    SUB2API_MANAGED_ENABLED: "true",
    SUB2API_MANAGED_ENVIRONMENT: "test",
    SUB2API_MANAGED_GROUP_ID: "1",
    SUB2API_MANAGED_INSTANCE_ID: "sandbox-cli-test",
    SUB2API_MANAGED_MAX_REQUEST_COST_MICRO_USD: "1000000",
    SUB2API_MANAGED_SANDBOX: "isolated",
    SUB2API_MANAGED_SECRET: "s".repeat(32),
  };
}

function run(overrides: NodeJS.ProcessEnv = {}, args: string[] = []) {
  const environment = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    name !== "BILLING_ENVIRONMENT" && name !== "STRIPE_SECRET_KEY" &&
    !name.startsWith("MANAGED_") && !name.startsWith("SUB2API_MANAGED_"),
  ));
  return spawnSync(process.execPath, [tsx, script, ...args], {
    cwd: root,
    encoding: "utf8",
    env: { ...environment, ...overrides },
  });
}

function readOutput(result: ReturnType<typeof run>): Record<string, unknown> {
  expect(result.error).toBeUndefined();
  expect(result.signal).toBeNull();
  expect(result.stdout.trim()).not.toBe("");
  return JSON.parse(result.stdout) as Record<string, unknown>;
}
