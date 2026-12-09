export {}

const args = process.argv.slice(2)
const lookbackDays = readPositiveInteger('--lookback-days=', 90, 366)
const limit = readPositiveInteger('--limit=', 1_000, 5_000)
const before = readDate('--before=') ?? new Date()
const since = new Date(before.getTime() - lookbackDays * 86_400_000)

const { auditUnknownUsageCosts } = await import('#/lib/usage-unknown-cost-audit.server')
const result = await auditUnknownUsageCosts({ before, limit, since })
console.log(JSON.stringify(result, null, 2))

function readDate(prefix: string) {
  const raw = args.find(argument => argument.startsWith(prefix))?.slice(prefix.length)
  if (raw === undefined) return null
  const value = new Date(raw)
  if (!Number.isFinite(value.getTime())) throw new Error(`${prefix.slice(0, -1)} must be an ISO date-time`)
  return value
}

function readPositiveInteger(prefix: string, fallback: number, maximum: number) {
  const raw = args.find(argument => argument.startsWith(prefix))?.slice(prefix.length)
  if (raw === undefined) return fallback
  const value = Number(raw)
  if (!Number.isSafeInteger(value) || value < 1 || value > maximum) {
    throw new Error(`${prefix.slice(0, -1)} must be an integer from 1 through ${maximum}`)
  }
  return value
}
