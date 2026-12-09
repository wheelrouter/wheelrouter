import { containsSourceFragment } from './lib/source-contract'
import { existsSync, readFileSync } from 'node:fs'

const failures: Array<string> = []

const dashboard = read('src/routes/dashboard.tsx')
const workspacesClient = read('src/lib/workspaces.ts')
const workspacesServer = read('src/lib/workspaces.server.ts')
const i18n = read('src/lib/i18n.tsx')

requireIncludes(dashboard, [
  'listWorkspaceMembers,',
  'listWorkspaceInvites,',
  'inviteWorkspaceMember,',
  'removeWorkspaceMember,',
  'updateWorkspaceMemberRole,',
  'cancelWorkspaceInvite,',
  'workspaceInviteRows',
  'workspaceMemberRows',
  'refreshWorkspaceMemberFacts',
  'Promise.all([',
  'listWorkspaceMembers()',
  'listWorkspaceInvites()',
  'data-dashboard-workspace-members-panel="true"',
  'data-dashboard-workspace-members-invite-form="true"',
  'data-dashboard-workspace-members-invite-email="true"',
  'data-dashboard-workspace-members-invite-role="true"',
  'data-dashboard-workspace-members-invite-submit="true"',
  'data-dashboard-workspace-members-action-status="true"',
  'data-dashboard-workspace-members-role-select={member.id}',
  'data-dashboard-workspace-members-remove={member.id}',
  'data-dashboard-workspace-members-invites="true"',
  'data-dashboard-workspace-members-invite-row={invite.id}',
  'data-dashboard-workspace-members-invite-cancel={invite.id}',
  'void onInviteWorkspaceMember()',
  'void onUpdateWorkspaceMemberRole(',
  'void onRemoveWorkspaceMember(member.user_id)',
  'void onCancelWorkspaceInvite(invite.id)',
  'member.user_id === activeWorkspace?.created_by',
  'setMemberInviteRole(',
  'readWorkspaceAssignableRole(event.target.value)',
  'return "viewer";',
  'data-dashboard-workspace-members-role-hint="true"',
  't("workspaces.members.roleViewer")',
  't("workspaces.members.rolesHint")',
  'value="viewer"',
  'value="member"',
  'value="admin"',
  'result.delivery === "sent"',
  'result.delivery === "sent"',
], 'Dashboard workspace members operation UI')

requireIncludes(workspacesClient, [
  "export const listWorkspaceInvites",
  "export const listWorkspaceMembers",
  "export const inviteWorkspaceMember",
  "export const removeWorkspaceMember",
  "export const updateWorkspaceMemberRole",
  "export const cancelWorkspaceInvite",
  "inviteWorkspaceMemberByEmailForUser",
  "removeOpenRouterWorkspaceMembersForUser",
  "updateOpenRouterWorkspaceMemberRoleForUser",
  "cancelWorkspaceInviteForUser",
  "return result.data",
  "export type WorkspaceAssignableRole = 'admin' | 'member' | 'viewer'",
], 'workspace members server functions')

requireIncludes(workspacesServer, [
  "export async function inviteWorkspaceMemberByEmailForUser",
  "status: 'invite_pending'",
  "deliverWorkspaceInvitationOutbox(queued.outboxId)",
  "hashWorkspaceInviteToken(token)",
  "export async function removeOpenRouterWorkspaceMembersForUser",
  "memberUserId !== existing.userId",
  "export async function updateOpenRouterWorkspaceMemberRoleForUser",
  "The workspace owner role cannot be changed.",
  "export async function cancelWorkspaceInviteForUser",
  "function toOpenRouterWorkspaceInvite",
  "expires_at:",
], 'workspace members backend safeguards')

requireIncludes(i18n, [
  '"workspaces.members.addLabel": "Invite member by email"',
  '"workspaces.members.addPlaceholder": "Member email"',
  '"workspaces.members.addHint":',
  '"workspaces.members.roleViewer": "Viewer (read-only)"',
  '"workspaces.members.rolesHint":',
  '"workspaces.members.addLabel": "通过邮箱邀请成员"',
  '"workspaces.members.addPlaceholder": "成员邮箱"',
  '"workspaces.members.addHint":',
  '"发送限时邀请；成员需使用被邀请的准确邮箱登录并接受。"',
  '"workspaces.members.roleViewer": "查看者（只读）"',
  '"查看者和成员均为只读角色；管理员可管理工作区设置和成员。"',
], 'workspace members invite copy')

if (failures.length > 0) {
  console.error('Dashboard workspace members contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log('Dashboard workspace members contract passed.')

function read(path: string) {
  if (!existsSync(path)) {
    failures.push(`${path} is missing`)
    return ''
  }

  return readFileSync(path, 'utf8')
}

function requireIncludes(contents: string, needles: Array<string>, label: string) {
  const normalizedContents = normalizeWhitespace(contents)
  for (const needle of needles) {
    if (
      !containsSourceFragment(contents, needle) &&
      !normalizedContents.includes(normalizeWhitespace(needle))
    ) {
      failures.push(`${label} is missing ${JSON.stringify(needle)}`)
    }
  }
}

function normalizeWhitespace(source: string) {
  return source.replace(/\s+/g, '')
}
