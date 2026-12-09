import { buildManagedReleaseReadiness } from '../src/lib/managed-release-readiness'

const report = buildManagedReleaseReadiness()
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
if (!report.ready) process.exitCode = 1
