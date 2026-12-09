import { describe, expect, it } from 'vitest'

import { readManagedNativeBindingConfig } from './managed-native-binding-config'

describe('managed native binding configuration', () => {
  it('is disabled by default', () => {
    expect(readManagedNativeBindingConfig({})).toEqual({ enabled: false })
  })

  it('requires managed core and a strong non-placeholder secret', () => {
    expect(() => readManagedNativeBindingConfig({ MANAGED_NATIVE_BINDING_ENABLED: 'true' }))
      .toThrow('requires SUB2API_MANAGED_ENABLED=true')
    expect(() => readManagedNativeBindingConfig({
      MANAGED_NATIVE_BINDING_ENABLED: 'true', SUB2API_MANAGED_ENABLED: 'true',
      MANAGED_NATIVE_BINDING_SECRET: 'replace-with-a-long-placeholder-secret',
    })).toThrow('non-placeholder secret')
  })

  it('accepts an explicitly enabled operator boundary', () => {
    expect(readManagedNativeBindingConfig({
      MANAGED_NATIVE_BINDING_ENABLED: 'true', SUB2API_MANAGED_ENABLED: 'true',
      MANAGED_NATIVE_BINDING_SECRET: 'test-only-random-operator-secret-123456789',
    })).toEqual({ enabled: true, secret: 'test-only-random-operator-secret-123456789' })
  })
})
