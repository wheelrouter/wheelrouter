import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'

function scan(source: string) {
  return JSON.parse(execFileSync('node', [
    '--input-type=module', '-e',
    `import { findProviderSecretCandidates } from './scripts/check-publication-provider-secrets.mjs';
     let source=''; for await (const part of process.stdin) source+=part;
     console.log(JSON.stringify(findProviderSecretCandidates('fixture.txt', source)));`,
  ], { encoding: 'utf8', input: source }))
}

describe('publication provider-secret pattern check', () => {
  const entropy = 'Ab1Cd2Ef3Gh4Ij5Kl6Mn7Op8Qr9St0Uv1Wx2Yz3'.repeat(2)

  it('detects OpenAI-shaped credentials without returning the credential value', () => {
    const key = `sk-${'proj-'}${entropy}`
    const result = scan(`heading\nOPENAI_API_KEY="${key}"`)
    expect(result).toEqual([{ path: 'fixture.txt', line: 2, kind: 'openai_project_key' }])
    expect(JSON.stringify(result)).not.toContain(key)
  })

  it.each(['AZURE_OPENAI_API_KEY', 'AZURE_AI_FOUNDRY_KEY', 'AI_FOUNDRY_API_KEY'])(
    'detects literal %s without exposing it', name => {
      const result = scan(`${name}="${entropy}"`)
      expect(result).toEqual([{ path: 'fixture.txt', line: 1, kind: 'azure_key_assignment' }])
      expect(JSON.stringify(result)).not.toContain(entropy)
    },
  )

  it('retains empty configuration references and explicit fixture values', () => {
    expect(scan('OPENAI_API_KEY=""\nAZURE_OPENAI_API_KEY=""')).toEqual([])
    expect(scan(`AZURE_OPENAI_API_KEY="fixture-${entropy}"`)).toEqual([])
    expect(scan('const key = process.env.AZURE_OPENAI_API_KEY')).toEqual([])
  })
})
