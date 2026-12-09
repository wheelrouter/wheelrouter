import assert from "node:assert/strict";

import {
  automationExecutionArchiveBlockedReason,
  classifyChildPreflightStatus,
  summarizeStatus,
} from "./check-automation-runtime-preflight";

assert.equal(
  classifyChildPreflightStatus({
    exitCode: 0,
    hasError: false,
    ready: false,
  }),
  "blocked",
  "an exit-zero manifest that still needs readiness evidence is blocked, not failed",
);

const pendingArchivePayload = {
  automation_id: "openrouter",
  checks: [
    { name: "source_receipt_exists", status: "passed" },
    { name: "source_status_overrides_exists", status: "passed" },
    { name: "source_brief_ready_to_archive", status: "failed" },
    { name: "archive_all_completed", status: "failed" },
    { name: "archive_completed_evidence_present", status: "failed" },
  ],
  object: "automation_operator_execution_archive_report",
  status: "failed",
  summary: {
    blocked_items: 0,
    failed_items: 0,
    pending_items: 52,
  },
};
const archiveBlocker =
  automationExecutionArchiveBlockedReason(pendingArchivePayload);
assert.match(
  archiveBlocker ?? "",
  /52 pending.*record completion evidence/i,
  "pending archive evidence should produce an actionable blocker",
);
assert.equal(
  classifyChildPreflightStatus({
    blockedReason: archiveBlocker,
    exitCode: 1,
    hasError: false,
    ready: false,
  }),
  "blocked",
  "the archive command's intentional evidence gate is blocked even when it exits one",
);

assert.equal(
  automationExecutionArchiveBlockedReason({
    ...pendingArchivePayload,
    checks: [{ name: "archive_schema_invalid", status: "failed" }],
  }),
  null,
  "an unrelated archive contract failure must not be disguised as an evidence blocker",
);
assert.equal(
  classifyChildPreflightStatus({
    exitCode: 1,
    hasError: false,
    ready: true,
  }),
  "failed",
  "a child exit failure wins over a stale passed/ready payload",
);
assert.equal(
  classifyChildPreflightStatus({
    blockedReason: archiveBlocker,
    exitCode: 1,
    hasError: true,
    ready: false,
  }),
  "failed",
  "a child process error must never be swallowed by blocked evidence",
);

assert.equal(
  summarizeStatus([
    { name: "manifest", status: "blocked" },
    { name: "environment", status: "warning" },
  ]),
  "blocked",
);
assert.equal(
  summarizeStatus([
    { name: "archive", status: "blocked" },
    { name: "child", status: "failed" },
  ]),
  "failed",
  "a real child failure must remain the aggregate result",
);

console.log("automation runtime preflight classification contract passed");
