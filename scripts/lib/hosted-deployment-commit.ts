const FULL_GIT_COMMIT = /^[0-9a-f]{40}$/i

export function readExpectedDeploymentCommit(input: string | undefined) {
  const commit = input?.trim().toLowerCase()

  if (!commit || !FULL_GIT_COMMIT.test(commit)) {
    throw new Error(
      'HOSTED_DEPLOYMENT_EXPECT_COMMIT must be the full 40-character Git commit SHA.',
    )
  }

  return commit
}

export function matchesExpectedDeploymentCommit(
  input: unknown,
  expected: string,
) {
  return (
    typeof input === 'string' &&
    input.trim().toLowerCase() === expected.toLowerCase()
  )
}
