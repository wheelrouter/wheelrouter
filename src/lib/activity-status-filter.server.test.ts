import { PgDialect } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'

import {
  buildActivityStatusCondition,
  normalizeActivityStatus,
} from './activity-status-filter.server'

const dialect = new PgDialect()

describe('Activity status filter', () => {
  it.each([undefined, null, '', 'all', 'unknown'])(
    'omits unsupported status %s',
    (status) => {
      expect(normalizeActivityStatus(status)).toBeUndefined()
      expect(buildActivityStatusCondition(status)).toBeUndefined()
    },
  )

  it('matches successful requests from 200 through 399', () => {
    const query = dialect.sqlToQuery(buildActivityStatusCondition('success')!)

    expect(query.sql).toContain('"status_code"::int >= 200')
    expect(query.sql).toContain('"status_code"::int < 400')
  })

  it('matches all errors, including guardrail errors', () => {
    const query = dialect.sqlToQuery(buildActivityStatusCondition('error')!)

    expect(query.sql).toContain('"status_code"::int >= 400')
    expect(query.sql).not.toContain('"error_message"')
  })

  it('matches only persisted guardrail rejection reasons', () => {
    const query = dialect.sqlToQuery(buildActivityStatusCondition('guardrail')!)

    expect(query.sql).toContain('"status_code"::int >= 400')
    expect(query.sql).toContain('coalesce("usage_event"."error_message", \'\') in')
    expect(query.params).toEqual([
      'workspace_monthly_budget_exceeded',
      'key_monthly_budget_exceeded',
      'key_budget_exceeded',
      'rate_limit_exceeded',
      'quota_exceeded',
      'daily_request_limit',
      'monthly_cost_limit',
      'insufficient_credits',
    ])
  })
})
