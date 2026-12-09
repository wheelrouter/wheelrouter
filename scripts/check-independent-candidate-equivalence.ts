import {
  independentCandidateEquivalenceManifest,
  validateIndependentCandidateEquivalenceManifest,
} from '../src/lib/independent-candidate-equivalence-manifest'

const validation = validateIndependentCandidateEquivalenceManifest(independentCandidateEquivalenceManifest)
const report = {
  ...independentCandidateEquivalenceManifest,
  validation,
}

process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)

if (!validation.valid || (process.argv.includes('--require-ready') && !validation.ready)) {
  process.exitCode = 1
}
