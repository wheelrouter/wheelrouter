import { readFile, stat } from 'node:fs/promises'

import {
  buildUnknownCostRepairPlan,
  MAX_UNKNOWN_COST_REPAIR_EVIDENCE_BYTES,
} from '#/lib/usage-unknown-cost-repair-plan'

try {
  const args = process.argv.slice(2)
  const evidenceFile = required(args, '--evidence-file=')
  const evidenceSha256 = required(args, '--evidence-sha256=')
  const metadata = await stat(evidenceFile)
  if (!metadata.isFile() || metadata.size < 1 || metadata.size > MAX_UNKNOWN_COST_REPAIR_EVIDENCE_BYTES) {
    throw new Error('unknown_cost_repair_evidence_file_invalid')
  }
  const [{ currentUnknownCostAuditLedgerScope }, evidenceRaw] = await Promise.all([
    import('#/lib/usage-unknown-cost-audit.server'),
    readFile(evidenceFile, 'utf8'),
  ])
  const plan = buildUnknownCostRepairPlan({
    evidenceRaw,
    evidenceSha256,
    expectedLedger: currentUnknownCostAuditLedgerScope(),
  })
  console.log(JSON.stringify(plan, null, 2))
} catch (error) {
  const message = error instanceof Error && /^unknown_cost_repair_[a-z_]+$/.test(error.message)
    ? error.message
    : 'unknown_cost_repair_plan_blocked'
  console.log(JSON.stringify({
    object: 'usage_unknown_cost_repair_plan_check',
    valid: false,
    blocker: message,
  }))
  process.exitCode = 1
}

function required(args: string[], prefix: string) {
  const value = args.find(argument => argument.startsWith(prefix))?.slice(prefix.length)
  if (!value) throw new Error('unknown_cost_repair_arguments_required')
  return value
}
