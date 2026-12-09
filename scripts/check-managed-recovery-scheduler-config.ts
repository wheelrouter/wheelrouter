import { readManagedRecoveryConfig } from "../src/lib/managed-recovery-config";

try {
  const config = readManagedRecoveryConfig();
  process.stdout.write(
    `${JSON.stringify({
      object: "managed_recovery_scheduler_readiness",
      enabled: config.enabled,
      ready: config.enabled,
      batch_limit: config.enabled ? config.batchLimit : null,
      endpoint: "/api/internal/managed-recovery",
      method: "POST",
      secret_configured: config.enabled,
    })}\n`,
  );
} catch (error) {
  process.stderr.write(
    `${JSON.stringify({
      object: "managed_recovery_scheduler_readiness",
      enabled: process.env.MANAGED_RECOVERY_ENABLED === "true",
      ready: false,
      error:
        error instanceof Error
          ? error.message
          : "Invalid managed recovery scheduler configuration",
    })}\n`,
  );
  process.exitCode = 1;
}
