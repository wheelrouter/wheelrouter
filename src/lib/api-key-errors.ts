export class ApiKeyWorkspaceNotFoundError extends Error {
  readonly code = 'workspace_not_found'
  readonly status = 404

  constructor(cause?: unknown) {
    super('Workspace not found.', { cause })
    this.name = 'ApiKeyWorkspaceNotFoundError'
  }
}

export class ApiKeyCreatorAttributionError extends Error {
  readonly code = 'invalid_creator_user_id'

  constructor(
    message: string,
    readonly status: 400 | 403 = 400,
  ) {
    super(message)
    this.name = 'ApiKeyCreatorAttributionError'
  }
}

export function isApiKeyWorkspaceNotFoundError(
  error: unknown,
): error is ApiKeyWorkspaceNotFoundError {
  return (
    error instanceof ApiKeyWorkspaceNotFoundError ||
    (error !== null &&
      error !== undefined &&
      typeof error === 'object' &&
      'code' in error &&
      error.code === 'workspace_not_found' &&
      'status' in error &&
      error.status === 404)
  )
}

export function isApiKeyCreatorAttributionError(
  error: unknown,
): error is ApiKeyCreatorAttributionError {
  return (
    error instanceof ApiKeyCreatorAttributionError ||
    (error !== null &&
      error !== undefined &&
      typeof error === 'object' &&
      'code' in error &&
      error.code === 'invalid_creator_user_id' &&
      'status' in error &&
      (error.status === 400 || error.status === 403))
  )
}
