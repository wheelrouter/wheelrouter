import { describe, expect, it } from 'vitest'
import { createProductionBuildEnvironment } from '../../scripts/lib/production-build-env'

describe('release build runtime environment', () => {
  it.each([undefined, 'test', 'development', 'production'])(
    'builds production JSX even when the gate inherited NODE_ENV=%s',
    mode => {
      const original = { NODE_ENV: mode, BILLING_PURCHASES_ENABLED: 'false' }
      const output = createProductionBuildEnvironment(original)
      expect(output.NODE_ENV).toBe('production')
      expect(output.BILLING_PURCHASES_ENABLED).toBe('false')
      expect(original.NODE_ENV).toBe(mode)
    },
  )
})
