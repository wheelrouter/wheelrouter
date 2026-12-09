import { readFileSync } from "node:fs";

const core = readFileSync("src/lib/stream-accounting-audit.server.ts", "utf8");
const job = readFileSync("scripts/audit-stream-accounting.ts", "utf8");
const smoke = readFileSync("scripts/smoke/stream-accounting-audit.ts", "utf8");
const packageJson = readFileSync("package.json", "utf8");
const contractRunner = readFileSync("scripts/check-contracts.ts", "utf8");
const failures: Array<string> = [];

check(
  "audit_finds_only_old_pending_stream_candidates",
  includesAll(core, [
    "currentUsageLedgerScope()",
    "eq(usageEvent.streamed, true)",
    'eq(usageEvent.streamAccountingState, "pending")',
    "isNull(usageEvent.streamAccountingState)",
    "eq(usageEvent.errorMessage, LEGACY_PENDING_ERROR)",
    "lte(usageEvent.createdAt, input.before)",
    "providerRequestId: usageEvent.providerRequestId",
  ]),
);
check(
  "audit_is_read_only",
  !core.includes(".update(") &&
    !core.includes(".delete(") &&
    !core.includes(".insert("),
);
check(
  "runtime_smoke_proves_audit_visibility_and_safety",
  includesAll(smoke, [
    "old_pending_is_reported_as_candidate",
    "legacy_pending_is_reported_during_rolling_deploy",
    "recent_pending_is_not_reported",
    "finalized_stream_is_not_reported",
    "audit_replay_is_deterministic",
    "audit_never_changes_usage_facts",
    "audit_never_changes_wallet_or_ledger",
  ]),
);
check(
  "operator_job_has_bounded_age_and_batch_controls",
  includesAll(job, [
    'readPositiveInteger("--older-than-minutes=", 15)',
    'readPositiveInteger("--limit=", 100)',
    'object: "stream_accounting_audit"',
  ]),
);
check(
  "package_and_contract_runner_expose_audit",
  includesAll(`${packageJson}\n${contractRunner}`, [
    '"stream-accounting:audit"',
    '"stream-accounting:audit-smoke"',
    '"stream-accounting:audit-check"',
    "scripts/check-stream-accounting-audit-contract.ts",
  ]),
);

if (failures.length > 0) {
  console.error("Stream accounting audit contract failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("Stream accounting audit contract passed.");

function check(name: string, passed: boolean) {
  if (!passed) failures.push(name);
}

function includesAll(source: string, needles: Array<string>) {
  return needles.every((needle) => source.includes(needle));
}
