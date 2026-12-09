// Explicitly opt-in, loopback-only migration acceptance. Creates and removes
// only its own uniquely named database; never targets production or sends mail.
// Both migration runners and DDL rollback are exercised against the real schema.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { Client } from "pg";
async function main() {
  const adminUrl = new URL(
    process.env.ROLE_SCHEMA_TEST_ADMIN_DATABASE_URL ?? "",
  );
  assert(["127.0.0.1", "localhost", "[::1]"].includes(adminUrl.hostname));
  const dbName = `agw_role_schema_${Date.now()}_${randomUUID().slice(0, 8)}`;
  const artifactDir = ".artifacts/workspace-role-schema";
  mkdirSync(artifactDir, { recursive: true });
  const target = new URL(adminUrl);
  target.pathname = "/" + dbName;
  const migration = "0104_workspace_developer_billing_roles.sql";
  const sql = readFileSync(`drizzle/${migration}`, "utf8");
  const checksum = createHash("sha256").update(sql).digest("hex");
  const source = readFileSync("scripts/apply-sql-migrations.mjs", "utf8");
  const files = [
    ...source
      .match(/const defaultFiles = \[([\s\S]*?)\n\]/)[1]
      .matchAll(/'([^']+\.sql)'/g),
  ].map((m) => m[1]);
  assert(files.includes(migration));
  const admin = new Client({
    connectionString: adminUrl.toString(),
    connectionTimeoutMillis: 5000,
  });
  let client,
    created = false,
    checks = 0;
  const check = (condition) => {
    assert(condition);
    checks++;
  };
  function run(file, selection, label) {
    const args = file.endsWith(".ts") ? ["--import", "tsx", file] : [file];
    const result = spawnSync(process.execPath, args, {
      env: {
        ...process.env,
        NODE_ENV: "test",
        DATABASE_URL: target.toString(),
        MIGRATION_DATABASE_URL: target.toString(),
        MIGRATION_FILES: selection.join(","),
        WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED: "false",
      },
      encoding: "utf8",
      timeout: 120000,
    });
    writeFileSync(
      `${artifactDir}/${label}.log`,
      `${result.stdout ?? ""}\n${result.stderr ?? ""}`,
    );
    check(result.status === 0);
  }
  async function snapshot() {
    const rows = await client.query(
      `SELECT * FROM (SELECT 'member' AS kind,row_to_json(m) AS row FROM workspace_member m UNION ALL SELECT 'invite',row_to_json(i) FROM workspace_invite i) snapshot ORDER BY kind,row::text`,
    );
    return JSON.stringify(rows.rows);
  }
  async function constraints() {
    return JSON.stringify(
      (
        await client.query(
          "SELECT conname,pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname IN ('workspace_member_role_check','workspace_invite_role_check') ORDER BY conname",
        )
      ).rows,
    );
  }
  async function role(table, id, role, allowed) {
    await client.query("SAVEPOINT role_test");
    let passed = true;
    try {
      await client.query(`UPDATE ${table} SET role=$1 WHERE id=$2`, [role, id]);
    } catch (e) {
      check(e.code === "23514");
      passed = false;
    }
    await client.query("ROLLBACK TO SAVEPOINT role_test");
    await client.query("RELEASE SAVEPOINT role_test");
    check(passed === allowed);
  }
  try {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${dbName}"`);
    created = true;
    run(
      "scripts/apply-sql-migrations.mjs",
      files.filter((f) => f !== migration),
      "role-baseline",
    );
    client = new Client({
      connectionString: target.toString(),
      connectionTimeoutMillis: 5000,
    });
    await client.connect();
    await client.query(
      `INSERT INTO "user" (id,name,email,email_verified,created_at,updated_at) VALUES ('role-owner','Role Fixture','role-owner@example.test',true,now(),now())`,
    );
    await client.query(
      `INSERT INTO workspace (id,user_id,name,slug,created_by) VALUES ('role-workspace','role-owner','Role Fixture','role-fixture','role-owner')`,
    );
    for (const role of ["owner", "admin", "member", "viewer"])
      await client.query(
        "INSERT INTO workspace_member (id,workspace_id,user_id,role) VALUES ($1,$2,$3,$4)",
        ["role-member-" + role, "role-workspace", "role-user-" + role, role],
      );
    for (const role of ["admin", "member", "viewer"])
      await client.query(
        `INSERT INTO workspace_invite (id,workspace_id,email,role,invited_by,expires_at) VALUES ($1,$2,$3,$4,'role-owner','2030-01-01')`,
        [
          "role-invite-" + role,
          "role-workspace",
          "role-" + role + "@example.test",
          role,
        ],
      );
    const before = await snapshot();
    const beforeConstraints = await constraints();
    await client.query("BEGIN");
    for (const r of ["developer", "billing"]) {
      await role("workspace_member", "role-member-admin", r, false);
      await role("workspace_invite", "role-invite-admin", r, false);
    }
    await client.query(sql);
    for (const r of ["developer", "billing"]) {
      await role("workspace_member", "role-member-admin", r, true);
      await role("workspace_invite", "role-invite-admin", r, true);
    }
    await role("workspace_member", "role-member-admin", "superuser", false);
    await role("workspace_invite", "role-invite-admin", "owner", false);
    check((await snapshot()) === before);
    check((await constraints()) !== beforeConstraints);
    await client.query("ROLLBACK");
    check((await snapshot()) === before);
    check((await constraints()) === beforeConstraints);
    run("scripts/apply-sql-migrations.ts", [migration], "role-typescript");
    check((await snapshot()) === before);
    await client.query("BEGIN");
    for (const r of ["developer", "billing"]) {
      await role("workspace_member", "role-member-admin", r, true);
      await role("workspace_invite", "role-invite-admin", r, true);
    }
    await role("workspace_member", "role-member-admin", "superuser", false);
    await role("workspace_invite", "role-invite-admin", "owner", false);
    await client.query("ROLLBACK");
    run("scripts/apply-sql-migrations.mjs", [migration], "role-esm-replay");
    const receipt = await client.query(
      "SELECT checksum FROM _ai_gateway_migrations WHERE filename=$1",
      [migration],
    );
    check(receipt.rows.length === 1);
    check(receipt.rows[0].checksum === checksum);
    check((await snapshot()) === before);
    const result = {
      scope: "disposable-loopback-postgresql",
      migration,
      checksum,
      checks,
      passed: true,
      originalRowsUnchanged: true,
      rollbackRestoredConstraints: true,
      typescriptApplied: true,
      esmIdempotentReplay: true,
      productionMigration: false,
    };
    writeFileSync(
      `${artifactDir}/result.json`,
      JSON.stringify(result, null, 2),
    );
    console.log(JSON.stringify(result));
  } catch (e) {
    console.error(
      JSON.stringify({
        passed: false,
        checks,
        code: e.code ?? "acceptance_failed",
      }),
    );
    process.exitCode = 1;
  } finally {
    if (client) await client.end();
    if (created) {
      await admin.query(`DROP DATABASE "${dbName}"`);
      console.log("Exact disposable database removed.");
    }
    await admin.end();
  }
}
main().catch(() => {
  console.error(
    JSON.stringify({
      passed: false,
      code: "local_role_schema_preflight_failed",
    }),
  );
  process.exitCode = 1;
});
