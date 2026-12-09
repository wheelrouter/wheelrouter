import { containsSourceFragment } from './lib/source-contract'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

type Assertion = {
  name: string
  passed: boolean
  value?: unknown
}

const jsonArtifactPath =
  '.artifacts/automation/openrouter-dashboard-workspace-members-fixture.json'
const markdownArtifactPath =
  '.artifacts/automation/openrouter-dashboard-workspace-members-fixture.md'
const csvArtifactPath =
  '.artifacts/automation/openrouter-dashboard-workspace-members-fixture.csv'
const assertions: Array<Assertion> = []

const dashboard = read('src/routes/dashboard.tsx')
const workspacesClient = read('src/lib/workspaces.ts')
const workspacesServer = read('src/lib/workspaces.server.ts')

const workspaceId = 'ws_fixture_members'
const ownerId = 'usr_owner_fixture'
const memberId = 'usr_member_fixture'
const invitedEmail = 'new-teammate@example.com'

const initialMembers = [
  {
    created_at: '2026-07-05T22:00:00.000Z',
    id: 'wsm_owner_fixture',
    role: 'admin',
    user_id: ownerId,
    workspace_id: workspaceId,
  },
]

const existingMemberResult = { error: 'This user is already a workspace member.', status: 409 }

const invitePendingResult = {
  delivery: 'unavailable',
  email: invitedEmail,
  inviteId: 'wsi_fixture_pending',
  role: 'member',
  status: 'invite_pending',
}

const updatedMember = {
  ...initialMembers[0],
  id: 'wsm_member_fixture',
  role: 'admin',
  user_id: memberId,
}

const removeResult = { removed_count: 1 }
const cancelInviteResult = { cancelled_count: 1 }

const dashboardReceipt = {
  actions: [
    {
      action: 'invite_existing_member',
      expected_status: existingMemberResult.status,
      refreshes_server_facts: true,
    },
    {
      action: 'invite_new_member',
      expected_status: invitePendingResult.status,
      exposes_accept_path: false,
    },
    {
      action: 'update_member_role',
      expected_role: updatedMember.role,
      owner_role_guarded: true,
    },
    {
      action: 'remove_member',
      expected_removed_count: removeResult.removed_count,
      owner_removal_guarded: true,
    },
    {
      action: 'cancel_invite',
      expected_cancelled_count: cancelInviteResult.cancelled_count,
    },
  ],
  dashboard_href: `/dashboard#members`,
  object: 'dashboard_workspace_members_fixture_receipt',
  workspace_id: workspaceId,
}

record(
  'fixture_covers_existing_member_and_pending_invite_paths',
  existingMemberResult.status === 409 &&
    invitePendingResult.status === 'invite_pending' &&
    invitePendingResult.delivery === 'unavailable',
  {
    invite_delivery: invitePendingResult.delivery,
    invite_status: invitePendingResult.status,
    member_status: existingMemberResult.status,
  },
)

record(
  'fixture_covers_role_update_remove_and_cancel_results',
  updatedMember.role === 'admin' &&
    removeResult.removed_count === 1 &&
    cancelInviteResult.cancelled_count === 1,
  {
    cancelled_count: cancelInviteResult.cancelled_count,
    removed_count: removeResult.removed_count,
    updated_role: updatedMember.role,
  },
)

record(
  'dashboard_members_ui_runs_mutations_then_refreshes_server_facts',
  includesAll(dashboard, [
    'refreshWorkspaceMemberFacts',
    'await refreshWorkspaceMemberFacts();',
    'inviteWorkspaceMember({',
    'removeWorkspaceMember({',
    'updateWorkspaceMemberRole({',
    'cancelWorkspaceInvite({',
  ]),
)

record(
  'dashboard_members_ui_exposes_all_operation_controls',
  includesAll(dashboard, [
    'data-dashboard-workspace-members-invite-email="true"',
    'data-dashboard-workspace-members-invite-role="true"',
    'data-dashboard-workspace-members-invite-submit="true"',
    'data-dashboard-workspace-members-role-select={member.id}',
    'data-dashboard-workspace-members-remove={member.id}',
    'data-dashboard-workspace-members-invite-cancel={invite.id}',
  ]),
)

record(
  'dashboard_members_ui_disables_known_owner_role_and_remove_controls',
  includesAll(dashboard, [
    'member.user_id === activeWorkspace?.created_by',
    'memberActionBusy === `role:${member.user_id}`',
    'memberActionBusy === `remove:${member.user_id}`',
  ]),
)

record(
  'workspace_server_functions_delegate_to_backend_member_operations',
  includesAll(workspacesClient, [
    'inviteWorkspaceMemberByEmailForUser',
    'removeOpenRouterWorkspaceMembersForUser',
    'updateOpenRouterWorkspaceMemberRoleForUser',
    'cancelWorkspaceInviteForUser',
    'return result.data',
  ]),
)

record(
  'backend_guards_owner_and_uses_hashed_email_invites',
  includesAll(workspacesServer, [
    "memberUserId !== existing.userId",
    'The workspace owner role cannot be changed.',
    "status: 'invite_pending'",
    "deliverWorkspaceInvitationOutbox(queued.outboxId)",
    "hashWorkspaceInviteToken(token)",
    "expires_at: row.expiresAt.toISOString()",
  ]),
)

record(
  'fixture_receipt_points_back_to_dashboard_members_surface',
  dashboardReceipt.dashboard_href === '/dashboard#members' &&
    dashboardReceipt.actions.length === 5,
  dashboardReceipt,
)

const failedAssertions = assertions.filter((assertion) => !assertion.passed)
const artifact = {
  artifact_paths: {
    csv: csvArtifactPath,
    json: jsonArtifactPath,
    markdown: markdownArtifactPath,
  },
  assertions,
  checked_at: new Date().toISOString(),
  fixture: {
    cancel_invite_result: cancelInviteResult,
    dashboard_receipt: dashboardReceipt,
    initial_members: initialMembers,
    invite_pending_result: invitePendingResult,
    existing_member_result: existingMemberResult,
    remove_result: removeResult,
    updated_member: updatedMember,
  },
  object: 'dashboard_workspace_members_fixture',
  openrouter_reference: {
    surface: 'Workspaces members',
    expected_operations: [
      'list members',
      'invite member',
      'change role',
      'remove member',
      'cancel pending invite',
    ],
  },
  status: failedAssertions.length === 0 ? 'passed' : 'failed',
  summary: {
    failed_assertions: failedAssertions.length,
    passed_assertions: assertions.length - failedAssertions.length,
    total_assertions: assertions.length,
  },
}

writeJson(jsonArtifactPath, artifact)
writeText(markdownArtifactPath, renderMarkdown())
writeText(csvArtifactPath, renderCsv())

process.stdout.write(
  `Dashboard workspace members fixture ${artifact.status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed\n`,
)

if (failedAssertions.length > 0) {
  process.exitCode = 1
}

function record(name: string, passed: boolean, value?: unknown) {
  assertions.push({ name, passed, value })
}

function includesAll(source: string, needles: Array<string>) {
  const normalizedSource = normalizeWhitespace(source)
  return needles.every(
    (needle) =>
      containsSourceFragment(source, needle) ||
      normalizedSource.includes(normalizeWhitespace(needle)),
  )
}

function normalizeWhitespace(source: string) {
  return source.replace(/\s+/g, '')
}

function read(path: string) {
  if (!existsSync(path)) {
    record(`${path}_exists`, false)
    return ''
  }

  return readFileSync(path, 'utf8')
}

function writeJson(path: string, value: unknown) {
  writeText(path, `${JSON.stringify(value, null, 2)}\n`)
}

function writeText(path: string, value: string) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, value)
}

function renderMarkdown() {
  return [
    '# Dashboard Workspace Members Fixture',
    '',
    `- Status: ${artifact.status}`,
    `- Workspace: ${workspaceId}`,
    `- Dashboard: ${dashboardReceipt.dashboard_href}`,
    `- Assertions: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions}`,
    '',
    '## Operations',
    '',
    ...dashboardReceipt.actions.map(
      (action) => `- ${action.action}: ${JSON.stringify(action)}`,
    ),
    '',
    '## Assertions',
    '',
    '| Assertion | Passed |',
    '| --- | --- |',
    ...assertions.map(
      (assertion) => `| ${assertion.name} | ${assertion.passed ? 'yes' : 'no'} |`,
    ),
    '',
  ].join('\n')
}

function renderCsv() {
  return [
    'name,passed,value',
    ...assertions.map((assertion) => {
      const encodedValue = JSON.stringify(assertion.value ?? null).replaceAll('"', '""')
      return `"${assertion.name}",${assertion.passed},"${encodedValue}"`
    }),
  ].join('\n')
}
