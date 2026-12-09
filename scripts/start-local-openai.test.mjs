import { test } from "node:test";
import assert from "node:assert/strict";
import { buildLocalOpenAIEnvironment } from "./start-local-openai.mjs";

const source = {
  OPENAI_API_KEY: "local-unit-test-only-key",
  DATABASE_URL: "postgresql://postgres@127.0.0.1:55479/wheelrouter",
  HTTPS_PROXY: "http://127.0.0.1:7890",
};
const session = {
  BETTER_AUTH_SECRET: "unit-auth",
  BYOK_ENCRYPTION_KEY: "unit-byok",
  WORKSPACE_INVITATION_ENCRYPTION_KEY: "unit-invite",
};
test("real mode cannot silently route to a fixture or a third-party endpoint", () => {
  for (const OPENAI_BASE_URL of [
    "http://127.0.0.1:3011/v1",
    "https://example.com/v1",
    "https://api.openai.com/v1?key=x",
  ]) {
    assert.throws(() =>
      buildLocalOpenAIEnvironment({ ...source, OPENAI_BASE_URL }, session),
    );
  }
  assert.throws(() =>
    buildLocalOpenAIEnvironment(
      { ...source, OPENAI_API_KEY: "local-preview-fixture-key" },
      session,
    ),
  );
});
test("real mode isolates database, secrets, purchases, models and native routes", () => {
  const env = buildLocalOpenAIEnvironment(source, session, {
    STRIPE_SECRET_KEY: "do-not-inherit",
    SUB2API_MANAGED_ENABLED: "true",
  });
  assert.equal(new URL(env.DATABASE_URL).pathname, "/wheelrouter_local_preview");
  assert.equal(env.STRIPE_SECRET_KEY, "");
  assert.equal(env.SUB2API_MANAGED_ENABLED, "false");
  assert.equal(env.BILLING_PURCHASES_ENABLED, "false");
  assert.equal(env.OPENAI_BASE_URL, "https://api.openai.com/v1");
  assert.equal(env.HTTPS_PROXY, source.HTTPS_PROXY);
  assert.equal(env.PLATFORM_ALLOWED_MODELS.split(",").length, 5);
  assert.throws(() =>
    buildLocalOpenAIEnvironment(
      {
        ...source,
        DATABASE_URL: "postgresql://postgres@example.com/production",
      },
      session,
    ),
  );
});
