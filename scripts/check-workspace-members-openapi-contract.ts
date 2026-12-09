import { existsSync, readFileSync } from 'node:fs'

const failures: Array<string> = []

const route = read('src/routes/workspaces/$id/members.ts')
const api = read('src/lib/workspaces-api.server.ts')
const server = read('src/lib/workspaces.server.ts')
const openapi = read('src/lib/openapi-contract.server.ts')

requireIncludes(route, [
  "createFileRoute('/workspaces/$id/members')",
  'handleOpenRouterWorkspaceMembersListRequest',
  'GET: ({ request, params })',
])

requireIncludes(api, [
  'handleOpenRouterWorkspaceMembersListRequest',
  'requireWorkspaceManagementKey(request)',
  'listOpenRouterWorkspaceMembersForUser',
  'return workspaceNotFound()',
  'return Response.json(result)',
])

requireIncludes(server, [
  'export async function listOpenRouterWorkspaceMembersForUser',
  'const members = rows.flatMap',
  'const member = toOpenRouterWorkspaceMember(row)',
  'total_count: members.length',
  'data: members',
  'export function normalizeStoredRole(role: unknown): WorkspaceRole | null',
  'inArray(workspaceMember.role, WORKSPACE_ROLES)',
])

requireIncludes(openapi, [
  'const workspaceMemberListResponseSchema',
  'role: { type: "string", enum: ["owner", "admin", "member", "viewer"] }',
  'role: { type: "string", enum: ["admin", "member", "viewer"] }',
  'items: { type: "string", minLength: 1, maxLength: 160 }',
  'required: ["data", "total_count"]',
  'data: { type: "array", items: workspaceMemberSchema }',
  // Local runtime still returns these as pagination extensions, but OpenRouter
  // only requires data and total_count for this endpoint.
  'has_more: { type: "boolean" }',
  'limit: { type: "integer" }',
  'offset: { type: "integer" }',
  '"/workspaces/{id}/members": {',
  'operationId: "listWorkspaceMembers"',
  'summary: "List workspace members"',
  '"/workspaces/{id}/members/add": {',
  'operationId: "bulkAddWorkspaceMembers"',
  'summary: "Add workspace members"',
  '"/workspaces/{id}/members/remove": {',
  'operationId: "bulkRemoveWorkspaceMembers"',
  'summary: "Remove workspace members"',
  'members with active workspace API keys must delete or disable those keys before removal',
  'tags: ["Workspaces"]',
  'security: bearerSecurity',
  'responses: jsonResponses(workspaceMemberListResponseSchema)',
  '"get /workspaces/{id}/members": [200, 401, 403, 404, 500]',
  '"post /workspaces/{id}/members/remove": [200, 400, 401, 403, 404, 500]',
  '"get /workspaces/{id}/members": "List workspace members"',
  '"post /workspaces/{id}/members/remove":',
])

if (failures.length > 0) {
  console.error('Workspace members OpenAPI contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log('Workspace members OpenAPI contract passed.')

function read(path: string) {
  if (!existsSync(path)) {
    failures.push(`${path} is missing`)
    return ''
  }

  return readFileSync(path, 'utf8')
}

function requireIncludes(contents: string, needles: Array<string>) {
  for (const needle of needles) {
    if (!contents.includes(needle)) {
      failures.push(`missing ${JSON.stringify(needle)}`)
    }
  }
}
