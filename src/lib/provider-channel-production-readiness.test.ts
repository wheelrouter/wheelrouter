import { describe, expect, it } from "vitest";

import {
  createProviderChannelProductionReadiness,
  parseProviderChannelProductionReadinessArgs,
  shouldFailProviderChannelProductionReadiness,
} from "../../scripts/check-provider-channel-production-readiness";

function secretStore(status: "disabled" | "invalid" | "ready") {
  return {
    configured_paths: status === "ready" ? 1 : 0,
    declared_bindings: status === "ready" ? 1 : 0,
    environment: "production",
    missing_bindings: [],
    object: "provider_channel_secret_store_readiness" as const,
    status,
  };
}

describe("Provider Channel production readiness", () => {
  it("keeps the current unconfigured environment and multiple attempts blocked", () => {
    const report = createProviderChannelProductionReadiness({
      recoveryStatus: "disabled",
      retryPolicyContractPassed: true,
      secretStore: secretStore("disabled"),
      zeroCostAdapterRegistrationCount: 0,
    });

    expect(report).toEqual({
      blockers: [
        "secret_store_not_configured",
        "recovery_not_configured",
        "trusted_adapter_zero_cost_evidence_missing",
      ],
      database_operations: 0,
      mode: "offline_configuration_only",
      multiple_attempts: "blocked",
      network_operations: 0,
      object: "provider_channel_production_readiness",
      provider_operations: 0,
      recovery: "blocked",
      retry_policy_contract: "ready",
      secret_store: "blocked",
      single_dispatch: "blocked",
      status: "blocked",
      zero_cost_adapter_registrations: 0,
    });
    expect(Object.isFrozen(report)).toBe(true);
    expect(Object.isFrozen(report.blockers)).toBe(true);
  });

  it("distinguishes single-dispatch configuration from multi-attempt evidence", () => {
    const report = createProviderChannelProductionReadiness({
      recoveryStatus: "ready",
      retryPolicyContractPassed: true,
      secretStore: secretStore("ready"),
      zeroCostAdapterRegistrationCount: 0,
    });

    expect(report.single_dispatch).toBe("ready");
    expect(report.recovery).toBe("ready");
    expect(report.multiple_attempts).toBe("blocked");
    expect(report.blockers).toEqual([
      "trusted_adapter_zero_cost_evidence_missing",
    ]);
  });

  it("fails closed when the retry policy contract itself does not pass", () => {
    const report = createProviderChannelProductionReadiness({
      recoveryStatus: "ready",
      retryPolicyContractPassed: false,
      secretStore: secretStore("ready"),
      zeroCostAdapterRegistrationCount: 0,
    });

    expect(report.retry_policy_contract).toBe("blocked");
    expect(report.blockers).toContain("retry_policy_contract_failed");
    expect(
      shouldFailProviderChannelProductionReadiness(
        report,
        parseProviderChannelProductionReadinessArgs([]),
      ),
    ).toBe(true);
  });

  it("supports independent strict gates without enabling capabilities", () => {
    const configured = createProviderChannelProductionReadiness({
      recoveryStatus: "ready",
      retryPolicyContractPassed: true,
      secretStore: secretStore("ready"),
      zeroCostAdapterRegistrationCount: 0,
    });
    const defaultOptions = parseProviderChannelProductionReadinessArgs([]);
    const multiAttemptOptions = parseProviderChannelProductionReadinessArgs([
      "--environment",
      "production",
      "--require-single-dispatch",
      "--require-recovery",
      "--require-multi-attempts",
    ]);

    expect(shouldFailProviderChannelProductionReadiness(configured, defaultOptions))
      .toBe(false);
    expect(
      shouldFailProviderChannelProductionReadiness(
        configured,
        multiAttemptOptions,
      ),
    ).toBe(true);
    expect(multiAttemptOptions.environment).toBe("production");
  });

  it("rejects duplicate, missing, and unknown arguments", () => {
    expect(() =>
      parseProviderChannelProductionReadinessArgs([
        "--require-recovery",
        "--require-recovery",
      ]),
    ).toThrow("invalid_arguments");
    expect(() =>
      parseProviderChannelProductionReadinessArgs(["--environment"]),
    ).toThrow("invalid_arguments");
    expect(() =>
      parseProviderChannelProductionReadinessArgs(["--unknown"]),
    ).toThrow("invalid_arguments");
  });

  it("contains only aggregate fixed fields without secret or runtime identities", () => {
    const report = createProviderChannelProductionReadiness({
      recoveryStatus: "invalid",
      retryPolicyContractPassed: true,
      secretStore: {
        ...secretStore("invalid"),
        missing_bindings: ["PRIVATE_BINDING_NAME"],
      },
      zeroCostAdapterRegistrationCount: 0,
    });
    const serialized = JSON.stringify(report);

    expect(serialized).not.toContain("PRIVATE_BINDING_NAME");
    expect(report.blockers).toEqual([
      "secret_store_invalid_configuration",
      "recovery_invalid_configuration",
      "trusted_adapter_zero_cost_evidence_missing",
    ]);
    expect(serialized).not.toMatch(/secret_reference|request_id|attempt_id/);
  });

  it("does not treat an injected registration as live multi-attempt acceptance", () => {
    const report = createProviderChannelProductionReadiness({
      recoveryStatus: "ready",
      retryPolicyContractPassed: true,
      secretStore: secretStore("ready"),
      zeroCostAdapterRegistrationCount: 1,
    });

    expect(report.multiple_attempts).toBe("blocked");
    expect(report.zero_cost_adapter_registrations).toBe(1);
    expect(report.blockers).toEqual([
      "live_multi_attempt_acceptance_missing",
    ]);
  });

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 65])(
    "fails closed on invalid registration count %s",
    (zeroCostAdapterRegistrationCount) => {
      const report = createProviderChannelProductionReadiness({
        recoveryStatus: "ready",
        retryPolicyContractPassed: true,
        secretStore: secretStore("ready"),
        zeroCostAdapterRegistrationCount,
      });

      expect(report.zero_cost_adapter_registrations).toBe(0);
      expect(report.blockers).toContain(
        "trusted_adapter_zero_cost_evidence_missing",
      );
    },
  );
});
