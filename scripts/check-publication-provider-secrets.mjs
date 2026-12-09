import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

function isSynthetic(value) {
  return /fixture|example|placeholder|dummy|test|demo|replace|redacted/i.test(value)
    || new Set(value).size < 12
}

/** Never return a matched credential, its prefix or its digest. */
export function findProviderSecretCandidates(path, source) {
  const findings = []
  const patterns = [
    ['openai_project_key', /\bsk-(?:proj-|svcacct-)[A-Za-z0-9_-]{40,}/g, 0],
    ['azure_key_assignment', /\b(?:AZURE_[A-Z0-9_]*(?:KEY|SECRET)|(?:AZURE_)?AI_FOUNDRY_[A-Z0-9_]*(?:KEY|SECRET))["']?\s*[:=]\s*["']?([A-Za-z0-9+/_=-]{32,128})["']?/g, 1],
  ]
  for (const [kind, pattern, group] of patterns) {
    for (const match of source.matchAll(pattern)) {
      const value = match[group]
      if (isSynthetic(value)) continue
      findings.push({
        path, line: source.slice(0, match.index).split('\n').length, kind,
      })
    }
  }
  return findings
}

export function scanTrackedProviderSecrets(root) {
  const paths = execFileSync('git', ['ls-files', '-z'], {
    cwd: root, encoding: 'utf8',
  }).split('\0').filter(Boolean)
  const findings = []
  const unreadable = []
  for (const path of paths) {
    try {
      findings.push(...findProviderSecretCandidates(
        path, readFileSync(resolve(root, path), 'utf8'),
      ))
    } catch {
      unreadable.push(path)
    }
  }
  return {
    object: 'publication_provider_secret_pattern_check',
    tracked_files: paths.length,
    findings,
    unreadable,
    pattern_check_passed: findings.length === 0 && unreadable.length === 0,
    public_release_approved: false,
    limitations: [
      'Does not scan old Git history, ignored local files, encoded or unknown secret formats.',
      'Synthetic classification is heuristic and is not provider revocation evidence.',
      'A passing result does not clear privacy, copyright, dependency or asset obligations.',
    ],
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const report = scanTrackedProviderSecrets(process.cwd())
  console.log(JSON.stringify(report, null, 2))
  if (!report.pattern_check_passed) process.exitCode = 1
}
