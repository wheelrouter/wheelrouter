export const MANAGED_RECOVERY_REMOTE_AUTHORIZATION_VALUE =
  "apply-approved-managed-recovery" as const;

export const MANAGED_RECOVERY_REMOTE_AUTHORIZATION_BLOCKERS = Object.freeze({
  databaseUrlMissing: Object.freeze({
    code: "managed_recovery_database_url_missing",
    message: "Managed recovery requires an explicit DATABASE_URL.",
  }),
  databaseUrlInvalid: Object.freeze({
    code: "managed_recovery_database_url_invalid",
    message: "Managed recovery requires a valid PostgreSQL DATABASE_URL.",
  }),
  remoteAuthorizationRequired: Object.freeze({
    code: "managed_recovery_remote_authorization_required",
    message: "Managed recovery for a remote database requires explicit authorization.",
  }),
  expectedRemoteHostMismatch: Object.freeze({
    code: "managed_recovery_expected_remote_host_mismatch",
    message: "Managed recovery requires the expected remote host to match the database target.",
  }),
} as const);

export type ManagedRecoveryRemoteAuthorizationInput = Readonly<{
  databaseUrl: string | null | undefined;
  remoteAuthorization: string | null | undefined;
  expectedRemoteHost: string | null | undefined;
}>;

export type ManagedRecoveryRemoteAuthorizationBlocker =
  (typeof MANAGED_RECOVERY_REMOTE_AUTHORIZATION_BLOCKERS)[keyof typeof MANAGED_RECOVERY_REMOTE_AUTHORIZATION_BLOCKERS];

export type ManagedRecoveryRemoteAuthorizationResult = Readonly<{
  allowed: boolean;
  target: "invalid" | "loopback" | "remote";
  hostname: string | null;
  blocker: ManagedRecoveryRemoteAuthorizationBlocker | null;
}>;

const LOOPBACK_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

function blocked(
  blocker: ManagedRecoveryRemoteAuthorizationBlocker,
  target: ManagedRecoveryRemoteAuthorizationResult["target"],
  hostname: string | null,
): ManagedRecoveryRemoteAuthorizationResult {
  return Object.freeze({ allowed: false, blocker, hostname, target });
}

export function evaluateManagedRecoveryRemoteAuthorization(
  input: ManagedRecoveryRemoteAuthorizationInput,
): ManagedRecoveryRemoteAuthorizationResult {
  const databaseUrl = input.databaseUrl?.trim();
  if (!databaseUrl) {
    return blocked(
      MANAGED_RECOVERY_REMOTE_AUTHORIZATION_BLOCKERS.databaseUrlMissing,
      "invalid",
      null,
    );
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(databaseUrl);
  } catch {
    return blocked(
      MANAGED_RECOVERY_REMOTE_AUTHORIZATION_BLOCKERS.databaseUrlInvalid,
      "invalid",
      null,
    );
  }

  if (
    (parsedUrl.protocol !== "postgres:" && parsedUrl.protocol !== "postgresql:") ||
    !parsedUrl.hostname
  ) {
    return blocked(
      MANAGED_RECOVERY_REMOTE_AUTHORIZATION_BLOCKERS.databaseUrlInvalid,
      "invalid",
      null,
    );
  }

  const hostname = parsedUrl.hostname.toLowerCase();
  if (LOOPBACK_HOSTNAMES.has(hostname)) {
    return Object.freeze({ allowed: true, blocker: null, hostname, target: "loopback" });
  }

  if (input.remoteAuthorization !== MANAGED_RECOVERY_REMOTE_AUTHORIZATION_VALUE) {
    return blocked(
      MANAGED_RECOVERY_REMOTE_AUTHORIZATION_BLOCKERS.remoteAuthorizationRequired,
      "remote",
      hostname,
    );
  }

  if (input.expectedRemoteHost?.trim().toLowerCase() !== hostname) {
    return blocked(
      MANAGED_RECOVERY_REMOTE_AUTHORIZATION_BLOCKERS.expectedRemoteHostMismatch,
      "remote",
      hostname,
    );
  }

  return Object.freeze({ allowed: true, blocker: null, hostname, target: "remote" });
}
