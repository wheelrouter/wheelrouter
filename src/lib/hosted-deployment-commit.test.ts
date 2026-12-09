import { describe, expect, it } from 'vitest'

import {
  matchesExpectedDeploymentCommit,
  readExpectedDeploymentCommit,
} from '../../scripts/lib/hosted-deployment-commit'

describe('hosted deployment commit verification', () => {
  const commit = '84a1d5c41f09a7f8d5c8909f3b71b1ad70161234'

  it('requires a full Git commit SHA', () => {
    expect(() => readExpectedDeploymentCommit(undefined)).toThrow(
      'HOSTED_DEPLOYMENT_EXPECT_COMMIT',
    )
    expect(() => readExpectedDeploymentCommit('84a1d5c')).toThrow(
      '40-character Git commit SHA',
    )
    expect(() => readExpectedDeploymentCommit('g'.repeat(40))).toThrow(
      '40-character Git commit SHA',
    )
    expect(() => readExpectedDeploymentCommit('a'.repeat(39))).toThrow(
      '40-character Git commit SHA',
    )
    expect(() => readExpectedDeploymentCommit('a'.repeat(41))).toThrow(
      '40-character Git commit SHA',
    )
    expect(readExpectedDeploymentCommit(commit.toUpperCase())).toBe(commit)
  })

  it('requires the hosted commit to match exactly', () => {
    expect(matchesExpectedDeploymentCommit(commit, commit)).toBe(true)
    expect(matchesExpectedDeploymentCommit(commit.toUpperCase(), commit)).toBe(
      true,
    )
    expect(matchesExpectedDeploymentCommit(commit.slice(0, 7), commit)).toBe(
      false,
    )
    expect(matchesExpectedDeploymentCommit(null, commit)).toBe(false)
    expect(
      matchesExpectedDeploymentCommit(
        '94a1d5c41f09a7f8d5c8909f3b71b1ad70161234',
        commit,
      ),
    ).toBe(false)
  })
})
