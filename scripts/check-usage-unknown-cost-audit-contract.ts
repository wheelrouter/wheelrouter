import { readFileSync } from 'node:fs'

const audit = readFileSync('src/lib/usage-unknown-cost-audit.server.ts', 'utf8')
const cli = readFileSync('scripts/audit-usage-unknown-cost.ts', 'utf8')
const planner = readFileSync('src/lib/usage-unknown-cost-repair-plan.ts', 'utf8')
const plannerCli = readFileSync('scripts/build-usage-unknown-cost-repair-plan.ts', 'utf8')
const packageJson = readFileSync('package.json', 'utf8')
const deployment = readFileSync('docs/deployment-checklist.md', 'utf8')

const failures: string[] = []
check('ledger_scoped', audit.includes('currentUsageLedgerScope()'))
check('read_only', !audit.includes('db.insert(') && !audit.includes('db.update(') && !audit.includes('db.delete('))
check('bounded', audit.includes('MAX_AUDIT_ROWS = 5_000') && cli.includes("readPositiveInteger('--lookback-days=', 90, 366)"))
check('safe_projection', !audit.includes('userId: usageEvent.userId') && !audit.includes('apiKeyId: usageEvent.apiKeyId') && !audit.includes('providerRequestId: usageEvent.providerRequestId') && !audit.includes('nativeReceiptId: usageEvent.nativeReceiptId'))
check('safe_report', audit.includes('identifiers_included: false') && audit.includes('raw_errors_included: false') && audit.includes('mutation_performed: false'))
check('operator_entrypoint', packageJson.includes('"usage-unknown-cost:audit"') && deployment.includes('pnpm usage-unknown-cost:audit'))
check('repair_plan_read_only', !planner.includes('db.insert(') && !planner.includes('db.update(') && !planner.includes('db.delete('))
check('repair_plan_pinned', planner.includes('unknown_cost_repair_evidence_checksum_mismatch') && plannerCli.includes("required(args, '--evidence-sha256=')"))
check('repair_plan_bounded_file', plannerCli.includes('MAX_UNKNOWN_COST_REPAIR_EVIDENCE_BYTES') && plannerCli.includes('metadata.isFile()'))
check('repair_plan_safe_failure', plannerCli.includes("blocker: message") && plannerCli.includes("unknown_cost_repair_plan_blocked"))
check('repair_plan_scoped', planner.includes('unknown_cost_repair_ledger_scope_mismatch'))
check('repair_plan_safe', planner.includes('mutation_authorized: false') && planner.includes('raw_evidence_included: false'))
check('repair_plan_entrypoint', packageJson.includes('"usage-unknown-cost:repair-plan"') && deployment.includes('pnpm usage-unknown-cost:repair-plan'))

if (failures.length > 0) {
  console.error('Unknown-cost audit contract failed:')
  for (const failure of failures) console.error(`- ${failure}`)
  process.exit(1)
}
console.log('Unknown-cost audit contract passed.')

function check(name: string, passed: boolean) {
  if (!passed) failures.push(name)
}
