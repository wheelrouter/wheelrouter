import { readJsonObjectBody } from '#/lib/http-json'
import { openAIError } from '#/lib/openai-compatible'

export async function handleWorkspaceInviteDecisionRequest(
  token: string,
  decision: 'accept' | 'reject',
) {
  const { readCurrentSession } = await import('#/lib/session.server')
  const session = await readCurrentSession()
  if (!session) {
    return openAIError(
      'Sign in to respond to a workspace invitation.',
      401,
      'authentication_required',
      'authentication_error',
    )
  }
  const { decideWorkspaceInviteForUser } = await import('#/lib/workspaces.server')
  const result = await decideWorkspaceInviteForUser(
    session.user.id,
    session.user.email,
    token,
    decision,
  )
  if ('error' in result) {
    return openAIError(
      result.error,
      result.status,
      'workspace_invitation_unavailable',
      'invalid_request_error',
    )
  }
  return Response.json(result)
}

export async function readWorkspaceInviteDecisionBody(request: Request) {
  const parsed = await readJsonObjectBody<{ decision?: unknown }>(request)
  if (!parsed.ok) return parsed.response
  if (parsed.body.decision !== 'accept' && parsed.body.decision !== 'reject') {
    return openAIError(
      'decision must be accept or reject.',
      400,
      'workspace_invitation_invalid',
      'invalid_request_error',
    )
  }
  return parsed.body.decision
}
