import { deleteFixtureUsers } from "../lib/delete-fixture-users";
import { readFileSync } from "node:fs";

import { eq, inArray } from "drizzle-orm";

import { db } from "../../src/db/index.ts";
import { apiKey, providerCredential, user } from "../../src/db/schema.ts";
import { withSmokeManagementKey } from "./api-keys.ts";
import { getAuthCookie } from "./auth.ts";
import { withSmokeByokCredential } from "./byok.ts";
import { withSmokeScopedApiKey } from "./control-plane.ts";
import { baseUrl } from "./http.ts";

type Assertion = { name: string; passed: boolean; value?: unknown };

const assertions: Array<Assertion> = [];
const email = `dashboard-key-lifecycle-${Date.now()}@example.com`;
const password = "!QAZ2wsx-Smoke";
let keyHash = "";
let plaintextKey = "";
let byokCredentialId = "";
let scopedKeyHash = "";
let scopedPlaintextKey = "";
let userId = "";

try {
  const dashboardSource = readFileSync(
    new URL("./dashboard.ts", import.meta.url),
    "utf8",
  );
  record(
    "dashboard_smoke_uses_management_key_lifecycle_wrapper",
    dashboardSource.includes("await withSmokeManagementKey(") &&
      dashboardSource.includes("plaintextKey: managementKey"),
  );
  const apiKeysSource = readFileSync(
    new URL("./api-keys.ts", import.meta.url),
    "utf8",
  );
  record(
    "dashboard_api_key_audit_uses_scoped_key_lifecycle_wrapper",
    apiKeysSource.includes("await withSmokeScopedApiKey(") &&
      apiKeysSource.includes("label: 'api-key-audit'"),
  );
  const byokSource = readFileSync(
    new URL("./byok.ts", import.meta.url),
    "utf8",
  );
  record(
    "dashboard_byok_smoke_uses_credential_lifecycle_wrapper",
    byokSource.includes("await withSmokeByokCredential(") &&
      byokSource.includes("/byok/{id} cleanup returned"),
  );

  const cookie = await getAuthCookie({ authEmail: email, authPassword: password });
  const [fixtureUser] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);
  userId = fixtureUser?.id ?? "";
  record("dashboard_management_key_fixture_user_created", Boolean(userId));
  if (!userId) throw new Error("fixture user was not persisted");

  await withSmokeManagementKey(cookie, async (key) => {
    keyHash = key.id;
    plaintextKey = key.plaintextKey;
    const [created] = await db
      .select({
        canManageKeys: apiKey.canManageKeys,
        expiresAt: apiKey.expiresAt,
        revokedAt: apiKey.revokedAt,
        userId: apiKey.userId,
      })
      .from(apiKey)
      .where(eq(apiKey.keyHash, key.id))
      .limit(1);
    const expiresAt = created?.expiresAt?.getTime() ?? 0;
    record(
      "dashboard_management_key_is_scoped_and_short_lived",
      created?.canManageKeys === true &&
        created.userId === userId &&
        created.revokedAt === null &&
        expiresAt > Date.now() &&
        expiresAt <= Date.now() + 61 * 60 * 1000,
      { expires_at: created?.expiresAt?.toISOString() ?? null },
    );

    const introspection = await fetch(`${baseUrl}/api/v1/key`, {
      headers: { authorization: `Bearer ${key.plaintextKey}` },
    });
    record("dashboard_management_key_is_usable_during_smoke", introspection.ok, {
      status: introspection.status,
    });

    const expectedFailure = new Error("injected scoped-key failure");
    let observedFailure: unknown = null;
    try {
      await withSmokeScopedApiKey(
        key.plaintextKey,
        { label: "failure-cleanup", requestsPerMinute: 1 },
        async (scopedKey) => {
          scopedKeyHash = scopedKey.hash;
          scopedPlaintextKey = scopedKey.plaintext;
          throw expectedFailure;
        },
      );
    } catch (error) {
      observedFailure = error;
    }
    record(
      "dashboard_scoped_key_cleanup_preserves_original_failure",
      observedFailure === expectedFailure,
      {
        observed_error:
          observedFailure instanceof Error ? observedFailure.message : null,
      },
    );

    const [revokedScopedKey] = await db
      .select({ revokedAt: apiKey.revokedAt })
      .from(apiKey)
      .where(eq(apiKey.keyHash, scopedKeyHash))
      .limit(1);
    record(
      "dashboard_scoped_key_cleanup_persists_revocation_fact",
      revokedScopedKey?.revokedAt instanceof Date,
      { revoked_at: revokedScopedKey?.revokedAt?.toISOString() ?? null },
    );

    const rejectedScopedKey = await fetch(`${baseUrl}/api/v1/key`, {
      headers: { authorization: `Bearer ${scopedPlaintextKey}` },
    });
    const rejectedScopedBody = (await rejectedScopedKey.json()) as {
      error?: { code?: unknown };
    };
    record(
      "dashboard_scoped_key_bearer_is_rejected_after_failure",
      rejectedScopedKey.status === 401 &&
        rejectedScopedBody.error?.code === "invalid_api_key",
      {
        code: rejectedScopedBody.error?.code ?? null,
        status: rejectedScopedKey.status,
      },
    );

    const expectedByokFailure = new Error("injected BYOK credential failure");
    let observedByokFailure: unknown = null;
    try {
      await withSmokeByokCredential(key.plaintextKey, async (credential) => {
        byokCredentialId = credential.id;
        throw expectedByokFailure;
      });
    } catch (error) {
      observedByokFailure = error;
    }
    record(
      "dashboard_byok_cleanup_preserves_original_failure",
      observedByokFailure === expectedByokFailure,
      {
        observed_error:
          observedByokFailure instanceof Error
            ? observedByokFailure.message
            : null,
      },
    );

    const [revokedByokCredential] = await db
      .select({
        encryptedKey: providerCredential.encryptedKey,
        encryptionIv: providerCredential.encryptionIv,
        encryptionTag: providerCredential.encryptionTag,
        keyLast4: providerCredential.keyLast4,
        keyPrefix: providerCredential.keyPrefix,
        revokedAt: providerCredential.revokedAt,
      })
      .from(providerCredential)
      .where(eq(providerCredential.id, byokCredentialId))
      .limit(1);
    record(
      "dashboard_byok_cleanup_wipes_encrypted_key_material",
      revokedByokCredential?.revokedAt instanceof Date &&
        revokedByokCredential.encryptedKey === "" &&
        revokedByokCredential.encryptionIv === "" &&
        revokedByokCredential.encryptionTag === "" &&
        revokedByokCredential.keyLast4 === "" &&
        revokedByokCredential.keyPrefix === "",
      {
        encrypted_key_length:
          revokedByokCredential?.encryptedKey.length ?? null,
        key_hint_length:
          (revokedByokCredential?.keyPrefix.length ?? 0) +
          (revokedByokCredential?.keyLast4.length ?? 0),
        revoked_at: revokedByokCredential?.revokedAt?.toISOString() ?? null,
      },
    );

    const missingByokCredential = await fetch(
      `${baseUrl}/byok/${byokCredentialId}`,
      { headers: { authorization: `Bearer ${key.plaintextKey}` } },
    );
    const missingByokBody = (await missingByokCredential.json()) as {
      error?: { code?: unknown };
    };
    record(
      "dashboard_byok_credential_is_hidden_after_failure_cleanup",
      missingByokCredential.status === 404 &&
        missingByokBody.error?.code === "byok_credential_not_found",
      {
        code: missingByokBody.error?.code ?? null,
        status: missingByokCredential.status,
      },
    );
  });

  const [revoked] = await db
    .select({ revokedAt: apiKey.revokedAt })
    .from(apiKey)
    .where(eq(apiKey.keyHash, keyHash))
    .limit(1);
  record(
    "dashboard_management_key_persists_revocation_fact",
    revoked?.revokedAt instanceof Date,
    { revoked_at: revoked?.revokedAt?.toISOString() ?? null },
  );

  const rejected = await fetch(`${baseUrl}/api/v1/key`, {
    headers: { authorization: `Bearer ${plaintextKey}` },
  });
  const rejectedBody = (await rejected.json()) as {
    error?: { code?: unknown };
  };
  record(
    "dashboard_management_key_bearer_is_rejected_after_cleanup",
    rejected.status === 401 && rejectedBody.error?.code === "invalid_api_key",
    { code: rejectedBody.error?.code ?? null, status: rejected.status },
  );
} catch (error) {
  record("dashboard_management_key_lifecycle_unhandled_error", false, {
    message: error instanceof Error ? error.message : String(error),
  });
} finally {
  if (userId) {
    await deleteFixtureUsers([userId]).catch(() => undefined);
  }
  const [remainingUser] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);
  const trackedKeyHashes = [keyHash, scopedKeyHash].filter(Boolean);
  const remainingKeys = trackedKeyHashes.length
    ? await db
        .select({ id: apiKey.id })
        .from(apiKey)
        .where(inArray(apiKey.keyHash, trackedKeyHashes))
    : [];
  const remainingByokCredentials = byokCredentialId
    ? await db
        .select({ id: providerCredential.id })
        .from(providerCredential)
        .where(eq(providerCredential.id, byokCredentialId))
    : [];
  record(
    "dashboard_management_key_fixture_is_removed",
    !remainingUser &&
      remainingKeys.length === 0 &&
      remainingByokCredentials.length === 0,
    {
      remaining_byok_credentials: remainingByokCredentials.length,
      remaining_keys: remainingKeys.length,
      remaining_user: Boolean(remainingUser),
    },
  );
}

const failed = assertions.filter((assertion) => !assertion.passed);
const result = {
  assertions,
  object: "dashboard_management_key_lifecycle_smoke",
  ready: failed.length === 0,
  status: failed.length === 0 ? "passed" : "failed",
  summary: {
    failed_assertions: failed.length,
    passed_assertions: assertions.length - failed.length,
    total_assertions: assertions.length,
  },
};
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
if (failed.length > 0) process.exitCode = 1;

function record(name: string, passed: boolean, value?: unknown) {
  assertions.push({ name, passed, ...(value === undefined ? {} : { value }) });
}
