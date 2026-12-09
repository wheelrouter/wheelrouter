import { describe, expect, it } from 'vitest'
import { assertControlledAccountTarget } from '../../scripts/smoke/controlled-account'

const target = {
  appBaseUrl: 'http://127.0.0.1:4000',
  databaseUrl: 'postgresql://fixture:fixture@127.0.0.1:5432/ci_test',
  providerBaseUrl: 'http://127.0.0.1:4001/v1',
  expectedProviderOrigin: 'http://127.0.0.1:4001',
  appManaged: '1',
}
describe('controlled verified-account fixture scope', () => {
  it('accepts only the explicitly managed loopback fixture', () => {
    expect(() => assertControlledAccountTarget(target)).not.toThrow()
  })
  it.each([
    { appManaged: undefined },
    { appBaseUrl: 'https://production.example' },
    { databaseUrl: 'postgresql://fixture:fixture@production.example/real' },
    { providerBaseUrl: 'https://api.openai.com/v1' },
    { expectedProviderOrigin: 'http://127.0.0.1:9999' },
  ])('rejects an unapproved fixture target %j', patch => {
    expect(() => assertControlledAccountTarget({ ...target, ...patch })).toThrow()
  })
})
