import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import https from "node:https";
import { syncBuiltinESMExports } from "node:module";
import { count, eq } from "drizzle-orm";

// Compatibility entry point: this now verifies control-plane/egress rejection,
// not external delivery. HTTPS transport is blocked even if a filter regresses.
const connection = process.env.TEST_DATABASE_URL?.trim();
if (!connection)
  throw new Error(
    "TEST_DATABASE_URL is required; runtime DATABASE_URL is never used.",
  );
const target = new URL(connection);
if (
  !["postgres:", "postgresql:"].includes(target.protocol) ||
  !["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) ||
  !/^\/agw_(functional|security|observability)_[a-z0-9_]+_test$/.test(
    target.pathname,
  ) ||
  target.search ||
  target.hash
) {
  throw new Error(
    "Use a dedicated loopback agw_functional_*_test, agw_security_*_test or agw_observability_*_test database.",
  );
}
process.env.DATABASE_URL = connection;
process.env.OBSERVABILITY_ENCRYPTION_KEY =
  "local-observability-fixture-not-a-production-key";
const originalRequest = https.request;
let networkAttempts = 0;
https.request = () => {
  networkAttempts++;
  throw new Error("External delivery is disabled in this control-plane smoke.");
};
syncBuiltinESMExports();

const { db, runWithRequestDatabase } = await import("#/db");
const { observabilityDestination, user, workspace } =
  await import("#/db/schema");
const { deleteFixtureUsers } = await import("../lib/delete-fixture-users");
const {
  createOpenRouterObservabilityDestinationForUser,
  updateOpenRouterObservabilityDestinationForUser,
  listEnabledWebhookDestinationsForRuntime,
} = await import("#/lib/observability-destinations.server");
const { buildWebhookPayload, deliverObservabilityTraceEvent } =
  await import("#/lib/observability-delivery.server");

const suffix = randomUUID();
const fixture = {
  apiKeyHash: `hash_observability_${suffix}`,
  userId: `usr_observability_${suffix}`,
};
const assertions: Array<{ name: string; passed: boolean }> = [];
const publicUrl = "https://93.184.216.34/traces";
try {
  const response = await runWithRequestDatabase(connection, async () => {
    try {
      const now = new Date();
      await db.insert(user).values({
        createdAt: now,
        email: `${fixture.userId}@example.invalid`,
        emailVerified: true,
        id: fixture.userId,
        image: null,
        name: "Observability control-plane fixture",
        updatedAt: now,
      });
      for (const url of [
        "http://127.0.0.1/traces",
        "https://127.0.0.1/traces",
        "https://10.0.0.1/traces",
        "https://169.254.169.254/traces",
        "https://[::1]/traces",
      ]) {
        const rejected = await createOpenRouterObservabilityDestinationForUser(
          fixture.userId,
          destination(url),
        );
        record(
          `private_endpoint_create_rejected_${new URL(url).protocol}_${new URL(url).hostname}`,
          "error" in rejected,
        );
      }
      const created = await createOpenRouterObservabilityDestinationForUser(
        fixture.userId,
        destination(publicUrl),
      );
      assert.ok(
        "data" in created,
        "Public HTTPS endpoint must be accepted by the control plane.",
      );
      record(
        "public_https_endpoint_control_plane_accepted",
        created.data.config.url === publicUrl,
      );
      const workspaceId = created.data.workspace_id;
      const id = created.data.id;
      for (const url of [
        "http://127.0.0.1/traces",
        "https://10.0.0.1/traces",
        "https://[::1]/traces",
      ]) {
        const rejected = await updateOpenRouterObservabilityDestinationForUser(
          fixture.userId,
          id,
          { config: { url } },
        );
        record(
          `private_endpoint_update_rejected_${new URL(url).hostname}`,
          Boolean(rejected && "error" in rejected),
        );
      }
      const disabled = await deliverObservabilityTraceEvent({
        event: traceEvent(fixture.apiKeyHash),
        userId: fixture.userId,
        workspaceId,
      });
      record(
        "workspace_broadcast_toggle_blocks_delivery",
        disabled.attempted === 0 && networkAttempts === 0,
      );
      await db
        .update(workspace)
        .set({ isObservabilityBroadcastEnabled: true })
        .where(eq(workspace.id, workspaceId));
      const wrongKey = await deliverObservabilityTraceEvent({
        event: traceEvent("hash_not_scoped"),
        userId: fixture.userId,
        workspaceId,
      });
      record(
        "api_key_filter_blocks_unscoped_delivery",
        wrongKey.attempted === 0 && networkAttempts === 0,
      );
      const [stored] = await listEnabledWebhookDestinationsForRuntime({
        userId: fixture.userId,
        workspaceId,
      });
      assert.ok(stored);
      record(
        "rejected_updates_preserve_public_target",
        stored.url === publicUrl,
      );
      const privateSentinel = "synthetic-prompt-content-never-export";
      const event = {
        ...traceEvent(fixture.apiKeyHash),
        prompt: privateSentinel,
        completion: privateSentinel,
      };
      const payload = buildWebhookPayload(stored, event);
      record(
        "privacy_mode_payload_omits_key_and_content",
        payload.api_key_hash === null &&
          payload.api_key_name === null &&
          payload.generation_id === "gen_observability_smoke" &&
          !JSON.stringify(payload).includes(privateSentinel),
      );
      record("no_external_network_delivery_attempted", networkAttempts === 0);
    } finally {
      await deleteFixtureUsers([fixture.userId]);
    }
    const countQueries = [
      db
        .select({ value: count() })
        .from(user)
        .where(eq(user.id, fixture.userId)),
      db
        .select({ value: count() })
        .from(workspace)
        .where(eq(workspace.userId, fixture.userId)),
      db
        .select({ value: count() })
        .from(observabilityDestination)
        .where(eq(observabilityDestination.userId, fixture.userId)),
    ];
    const counts: number[] = [];
    for (const query of countQueries) counts.push((await query)[0].value);
    record(
      "fixture_rows_are_removed",
      counts.every((value) => value === 0),
    );
    const failed = assertions.filter((item) => !item.passed).length;
    return Response.json({
      assertions,
      object: "observability_webhook_delivery_smoke",
      evidence:
        "isolated PostgreSQL control-plane/egress rejection; metadata payload only; no network delivery",
      status: failed ? "failed" : "passed",
      summary: {
        failed,
        passed: assertions.length - failed,
        total: assertions.length,
      },
    });
  });
  const result = await response.json();
  console.log(JSON.stringify(result));
  if (result.status !== "passed") process.exitCode = 1;
} finally {
  https.request = originalRequest;
  syncBuiltinESMExports();
}

function destination(url: string) {
  return {
    api_key_hashes: [fixture.apiKeyHash],
    config: { url, headers: { "x-observability-smoke": "present" } },
    enabled: true,
    name: "Control-plane webhook smoke",
    privacy_mode: true,
    sampling_rate: 1,
    type: "webhook",
  };
}
function traceEvent(apiKeyHash: string) {
  return {
    apiKeyHash,
    apiKeyName: "smoke key",
    completionTokens: 12,
    costMicroUsd: 3400,
    generationId: "gen_observability_smoke",
    latencyMs: 250,
    model: "openai/gpt-4.1-mini",
    promptTokens: 8,
    provider: "openai",
    statusCode: 200,
    streamed: false,
    totalTokens: 20,
  };
}
function record(name: string, passed: boolean) {
  assertions.push({ name, passed });
}
