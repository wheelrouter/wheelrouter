import { fileURLToPath } from 'node:url'

import { defineConfig } from 'vitest/config'

const root = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  resolve: {
    alias: {
      '#': `${root}src`,
      '@': `${root}src`,
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
    pool: 'forks',
    // Full-catalog jsdom suites are memory/CPU heavy. Bound forks consistently
    // across developer machines and the two-core GitHub runner.
    maxWorkers: 2,
    watch: false,
  },
})
