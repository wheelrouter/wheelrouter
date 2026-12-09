export {}

const args = process.argv.slice(2)
const page = readPositiveInteger('--page=', 1)
const pageSize = readPositiveInteger('--page-size=', 25)

const { readManagedCoreConfig } = await import('#/lib/sub2api-managed-client.server')
const config = readManagedCoreConfig()
if (!config) throw new Error('Explicit managed-core configuration required')
const { auditPendingManagedReconciliation } = await import('#/lib/managed-reconciliation-audit.server')
const result = await auditPendingManagedReconciliation({ config, page, pageSize })
console.log(JSON.stringify(result, null, 2))

function readPositiveInteger(prefix: string, fallback: number) {
  const raw = args.find(argument => argument.startsWith(prefix))?.slice(prefix.length)
  if (raw === undefined) return fallback
  const value = Number(raw)
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`${prefix.slice(0, -1)} must be a positive integer`)
  return value
}
