import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";

const connection = process.env.BYOK_TEST_DATABASE_URL?.trim();
if (!connection)
  throw new Error(
    "BYOK_TEST_DATABASE_URL is required; runtime DATABASE_URL is never used.",
  );
const target = new URL(connection);
if (
  !["postgres:", "postgresql:"].includes(target.protocol) ||
  !["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) ||
  !/^\/agw_(security|functional)_[a-z0-9_]+_test$/.test(target.pathname) ||
  target.search ||
  target.hash
) {
  throw new Error(
    "Use a dedicated loopback agw_security_*_test or agw_functional_*_test database.",
  );
}
process.env.DATABASE_URL = connection;
process.env.BYOK_ENCRYPTION_KEY = "local-security-fixture-not-a-production-key";
const {
  createProviderCredentialForUser,
  getProviderCredentialForUser,
  listProviderCredentialsForUser,
  updateProviderCredentialForUser,
  revokeProviderCredentialForUser,
} = await import("../src/lib/byok.server");
const { removeOpenRouterWorkspaceMembersForUser } =
  await import("../src/lib/workspaces.server");
const { runWithRequestDatabase } = await import("../src/db");
const sql = new pg.Client({ connectionString: connection });
await sql.connect();
const owner = `byok-security-owner-${randomUUID()}`;
const member = `byok-security-member-${randomUUID()}`;
const workspaceId = `byok-security-workspace-${randomUUID()}`;
let cases = 0;
try {
  await sql.query(
    `INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at)
    VALUES ($1, 'BYOK fixture', $1 || '@example.invalid', true, now(), now()),
           ($2, 'BYOK fixture', $2 || '@example.invalid', true, now(), now())`,
    [owner, member],
  );
  await sql.query(
    `INSERT INTO workspace (id, user_id, name, slug, created_by)
    VALUES ($1,$2,'BYOK fixture',$1,$2)`,
    [workspaceId, owner],
  );
  await addMember();
  // Use request-scoped clients so the harness closes every connection.
  await runWithRequestDatabase(connection, async () => {
    const personal = await createProviderCredentialForUser(member, {
      provider: "openai",
      providerKey: "synthetic-fixture-key",
    });
    const shared = await createProviderCredentialForUser(member, {
      provider: "openai",
      providerKey: "synthetic-fixture-key",
      workspaceId,
    });
    assert.ok("id" in personal && "id" in shared);
    assert.ok(await getProviderCredentialForUser(member, shared.id));
    assert.ok(
      await updateProviderCredentialForUser(member, shared.id, {
        name: "Before removal",
      }),
    );
    cases++;

    assert.deepEqual(
      await removeOpenRouterWorkspaceMembersForUser(owner, workspaceId, [
        member,
      ]),
      { removed_count: 1 },
    );
    assert.equal(await getProviderCredentialForUser(member, shared.id), null);
    assert.equal(
      await updateProviderCredentialForUser(member, shared.id, {
        name: "Forbidden rename",
      }),
      null,
    );
    assert.equal(
      await revokeProviderCredentialForUser(member, shared.id),
      null,
    );
    assert.deepEqual(
      await listProviderCredentialsForUser(member, workspaceId),
      [],
    );
    assert.equal(
      (await listProviderCredentialsForUser(member)).some(
        (row) => row.id === shared.id,
      ),
      false,
    );
    const deniedCreate = await createProviderCredentialForUser(member, {
      provider: "openai",
      providerKey: "synthetic-fixture-key",
      workspaceId,
    });
    assert.ok("error" in deniedCreate);
    const unchanged = await sql.query(
      "SELECT name, revoked_at FROM provider_credential WHERE id=$1",
      [shared.id],
    );
    assert.equal(unchanged.rows[0].name, "Before removal");
    assert.equal(unchanged.rows[0].revoked_at, null);
    cases++;

    assert.ok(await getProviderCredentialForUser(member, personal.id));
    assert.ok(
      await updateProviderCredentialForUser(member, personal.id, {
        name: "Personal still accessible",
      }),
    );
    assert.deepEqual(
      await revokeProviderCredentialForUser(member, personal.id),
      { deleted: true },
    );
    assert.equal(await getProviderCredentialForUser(owner, shared.id), null);
    cases++;

    await addMember("member");
    assert.equal(await getProviderCredentialForUser(member, shared.id), null);
    assert.equal(
      await updateProviderCredentialForUser(member, shared.id, {
        name: "Demoted",
      }),
      null,
    );
    assert.equal(
      await revokeProviderCredentialForUser(member, shared.id),
      null,
    );
    cases++;

    await sql.query(
      "UPDATE workspace_member SET role='admin' WHERE workspace_id=$1 AND user_id=$2",
      [workspaceId, member],
    );
    assert.ok(await getProviderCredentialForUser(member, shared.id));
    // Hold the same locks used by member removal, then start credential revoke.
    // Revoke must wait and re-read membership after the removal commits.
    await sql.query("BEGIN");
    await sql.query("SELECT id FROM workspace WHERE id=$1 FOR UPDATE", [
      workspaceId,
    ]);
    await sql.query(
      "DELETE FROM workspace_member WHERE workspace_id=$1 AND user_id=$2",
      [workspaceId, member],
    );
    let finished = false;
    const pendingRevoke = revokeProviderCredentialForUser(
      member,
      shared.id,
    ).then((value) => {
      finished = true;
      return value;
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(finished, false);
    await sql.query("COMMIT");
    assert.equal(await pendingRevoke, null);
    cases++;

    await addMember();
    assert.deepEqual(await revokeProviderCredentialForUser(member, shared.id), {
      deleted: true,
    });
    const wiped = await sql.query(
      "SELECT encrypted_key, encryption_iv, encryption_tag, revoked_at FROM provider_credential WHERE id=$1",
      [shared.id],
    );
    assert.equal(wiped.rows[0].encrypted_key, "");
    assert.equal(wiped.rows[0].encryption_iv, "");
    assert.equal(wiped.rows[0].encryption_tag, "");
    assert.ok(wiped.rows[0].revoked_at);
    cases++;
    return new Response(null, { status: 204 });
  });
  console.log(
    JSON.stringify({
      status: "passed",
      cases,
      scope:
        "workspace BYOK removal, demotion, personal ownership, concurrent revocation and key erasure",
    }),
  );
} finally {
  await sql.query("ROLLBACK");
  await sql.query('DELETE FROM "user" WHERE id = ANY($1::text[])', [
    [owner, member],
  ]);
  await sql.end();
}

async function addMember(role = "admin") {
  await sql.query(
    "INSERT INTO workspace_member (id, workspace_id, user_id, role) VALUES ($1,$2,$3,$4)",
    [randomUUID(), workspaceId, member, role],
  );
}
