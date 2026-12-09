import { containsSourceFragment } from './lib/source-contract'
import { existsSync, readFileSync } from 'node:fs'

const failures: Array<string> = []

const packageJson = read('package.json')
const controlledProvider = read('scripts/smoke/personal-first-success-controlled-provider.ts')
const runtimeRunner = read('scripts/check-runtime-smokes.ts')
const runtimeSmoke = read('scripts/smoke/workspace-members-runtime.ts')
const schema = read('src/db/schema.ts')
const server = read('src/lib/workspaces.server.ts')
const api = read('src/lib/workspaces-api.server.ts')
const apiKeys = read('src/lib/api-keys.server.ts')
const apiKeyErrors = read('src/lib/api-key-errors.ts')
const managementApi = read('src/lib/api-key-management-api.server.ts')
const dashboardApi = read('src/routes/api/keys.ts')
const openapi = read('src/lib/openapi-contract.server.ts')
const migration = read('drizzle/0063_api_key_workspace_foreign_key.sql')
const creatorAttributionMigration = read(
  'drizzle/0064_api_key_creator_user_id.sql',
)
const migrationRunnerTs = read('scripts/apply-sql-migrations.ts')
const migrationRunnerMjs = read('scripts/apply-sql-migrations.mjs')

requireIncludes(
  server,
  [
    'apiKey,',
    'workspaceMember,',
    "from '#/db/schema'",
    '.leftJoin(workspaceMember, memberJoin)',
    'getAccessibleWorkspaceRowForUser',
    'return rows.length === 1 ? rows[0].row : null',
    'activeWorkspaceApiKeys',
    'eq(apiKey.workspaceId, existing.id)',
    'removableMemberKeyCondition',
    'inArray(apiKey.creatorUserId, existingUserIds)',
    'isNull(apiKey.creatorUserId)',
    'inArray(apiKey.userId, existingUserIds)',
    'isNull(apiKey.disabledAt)',
    'isNull(apiKey.revokedAt)',
    'or(isNull(apiKey.expiresAt), gt(apiKey.expiresAt, new Date()))',
    'Workspace members with active API keys cannot be removed.',
    'Workspaces with API keys cannot be deleted.',
    'Delete the workspace API keys first.',
    'db.transaction',
    ".for('update')",
    'The default workspace cannot be deleted.',
    'return db.transaction(async (tx) => {',
    'db',
    '.delete(workspaceMember)',
    'orderBy(workspaceMember.userId)',
    'const memberLockUserIds = [',
    '...sortedRemovableUserIds,',
    'const existingUserIds = lockedMembers',
    'requestedRemovableUserIds.has(member.userId)',
    'inArray(workspaceMember.userId, existingUserIds)',
    ".for('key share')",
    '.update(apiKey)',
    '.set({ revokedAt: new Date() })',
    '.returning({ id: apiKey.id })',
    "reason: 'workspace_member_removed'",
    'apiKeyAuditEvent',
    'activeManagementKeys',
    '!isAdminRole(role.value)',
    'eq(apiKey.canManageKeys, true)',
    'Workspace admins with active management keys cannot be downgraded.',
    'memberUserIdsToLock',
    '.orderBy(asc(workspaceMember.userId))',
    "lockedActor.role !== 'admin'",
    'Only workspace admins can update member roles.',
    'eq(workspaceMember.id, lockedMember.id)',
    "reason: 'workspace_member_role_downgraded'",
    'newRole: role.value',
    'await tx',
  ],
  'workspace members backend active-key blocker',
)

requireIncludes(
  api,
  [
    'handleOpenRouterWorkspaceMembersRemoveRequest',
    'handleOpenRouterWorkspaceDeleteRequest',
    'removeOpenRouterWorkspaceMembersForUser',
    "result.error ?? 'Workspace cannot be deleted.'",
    'result.status ?? 400',
  ],
  'workspace members API error status propagation',
)

requireIncludes(
  apiKeys,
  [
    '.leftJoin(workspace, eq(apiKey.workspaceId, workspace.id))',
    'row.resolvedWorkspaceId !== row.workspaceId',
    'isWorkspaceApiKeyForeignKeyViolation',
    "current = 'cause' in current ? current.cause : undefined",
    "current.code === '23503'",
    "current.constraint === 'api_key_workspace_id_workspace_id_fk'",
    'new ApiKeyWorkspaceNotFoundError(error)',
    'new ApiKeyWorkspaceNotFoundError()',
    'resolveWorkspaceRoleForUser',
    'evaluateWorkspaceCapability',
    'parseWorkspaceDeveloperBillingRolesEnabled',
    "'workspace_read'",
    "'own_key_manage'",
    "'shared_key_manage'",
    "'shared_key_metadata_read'",
    "'inference_execute'",
    "'shared_key_use'",
    'resolveWorkspaceAccessForApiKey',
    'workspaceId !== undefined && workspaceId !== workspaceScope',
    'Workspace members cannot create shared or management keys.',
    'workspaceMember,',
    ".for('key share')",
    ".for('update')",
    'role: workspaceMember.role',
    'createApiKeyWithExecutor',
    'createApiKeyWithOptionalAudit',
    'assertWorkspaceKeyCreationCapability',
    'assertWorkspaceMutationAccess',
    'evaluateWorkspaceCapability(role, requiredCapability',
    'workspaceScopeCondition(workspaceScope)',
    'const row = await persistUpdate(tx)',
  ],
  'workspace API key foreign-key safety',
)

requireIncludes(
  apiKeyErrors,
  [
    'class ApiKeyWorkspaceNotFoundError',
    "readonly code = 'workspace_not_found'",
    'readonly status = 404',
    'isApiKeyWorkspaceNotFoundError',
  ],
  'workspace API key typed error contract',
)

requireIncludes(
  managementApi,
  [
    "'Workspace not found.'",
    "'workspace_not_found'",
    "'invalid_request_error'",
    "'workspace_id'",
    'isApiKeyWorkspaceNotFoundError',
    'disabled and workspace_id cannot be updated in the same request.',
  ],
  'management API workspace race response',
)

requireIncludes(
  dashboardApi,
  [
    'isApiKeyWorkspaceNotFoundError',
    'readDashboardWorkspaceScope',
    'if (!workspaceId.ok) return workspaceId.response;',
    'workspaceId.value,',
    'if (!keyId) return apiKeyNotFoundResponse();',
    'createApiKeyForCurrentUser',
    'setApiKeyDisabledForCurrentUser',
    'updateApiKeyAllowedModelsForCurrentUser',
    'revokeApiKeyForCurrentUser',
    'code: "workspace_not_found"',
  ],
  'dashboard API workspace update response',
)

requireIncludes(
  openapi,
  [
    'operationId: "bulkRemoveWorkspaceMembers"',
    'members with active workspace API keys must delete or disable those keys before removal',
    '"post /workspaces/{id}/members/remove": [200, 400, 401, 403, 404, 500]',
    'The default workspace cannot be deleted. Workspaces with API keys cannot be deleted; delete the keys first.',
    '"post /keys": [201, 400, 401, 403, 404, 429, 500]',
  ],
  'workspace members OpenAPI active-key removal contract',
)

requireIncludes(
  packageJson,
  [
    '"workspace-members-backend-facts:check"',
    '"dashboard-workspace-members-runtime:check"',
    'scripts/check-workspace-members-backend-facts-contract.ts',
    '"smoke:workspace-members-runtime"',
    '"runtime-smokes:workspace-members"',
    '--only workspace-members-runtime --require-pass --no-artifacts',
    '--workspace-members-runtime',
    '--production-app',
  ],
  'workspace members backend facts package gate',
)

requireIncludes(
  runtimeRunner,
  [
    'args: ["--workspace-members-runtime", "--production-app"]',
    'label: "Workspace members runtime smoke"',
    'requiresBaseUrl: false',
    'slug: "workspace-members-runtime"',
    'slug: "personal-first-success-controlled-provider"',
    'check.slug === undefined',
    'const writeArtifacts = !cliArgs.includes("--no-artifacts")',
    'if (writeArtifacts)',
  ],
  'workspace members unified runtime runner',
)

requireIncludes(
  controlledProvider,
  [
    '--workspace-members-runtime',
    'scripts/smoke/workspace-members-runtime.ts',
    '/api/auth/get-session',
    'child.exitCode !== null',
  ],
  'workspace members controlled runtime dispatch',
)
requireMatches(
  controlledProvider,
  [
    /response\.status\s*===\s*200\s*&&\s*body(?:Text)?(?:\.trim\(\))?\s*===\s*["']null["']/,
  ],
  'workspace members controlled runtime readiness response',
)

requireIncludes(
  runtimeSmoke,
  [
    'workspace_members_bulk_add_returns_member_role',
    'workspace_members_list_reports_complete_count',
    'workspace_existing_member_invite_is_rejected_without_role_change',
    'workspace_member_role_update_persists',
    'workspace_actor_role_update_serializes_before_actor_downgrade',
    'workspace_actor_downgrade_blocks_stale_role_update',
    'runWorkspaceActorDowngradeRoleRace',
    'workspace_pending_invite_is_server_backed',
    'workspace_pending_invite_can_be_cancelled',
    'workspace_assigned_member_can_list_and_read_workspace',
    'workspace_assigned_member_dashboard_contains_workspace',
    'workspace_member_cannot_update_workspace_settings',
    'workspace_member_management_key_escalation_is_blocked',
    'workspace_member_promoted_before_management_key_race',
    'workspace_admin_management_key_create_wins_downgrade_race',
    'workspace_admin_management_key_revoked_before_downgrade_first',
    'workspace_admin_downgrade_wins_management_key_create_race',
    'workspace_admin_key_promotion_wins_downgrade_race',
    'workspace_admin_downgrade_wins_key_promotion_race',
    'runWorkspaceAdminDowngradeKeyRace',
    'workspace_member_creates_own_scoped_api_key',
    'workspace_owner_cannot_attribute_key_to_nonmember',
    'workspace_owner_key_persists_member_creator_attribution',
    'workspace_member_attributed_key_blocks_member_removal',
    'workspace_member_attributed_key_can_be_revoked',
    'apiKey.creatorUserId',
    'remainingCreatorAttributionKeys',
    'workspace_member_cannot_promote_scoped_api_key',
    'workspace_member_scoped_key_authenticates',
    'workspace_member_active_key_blocks_own_removal',
    'workspace_member_revokes_key_before_removal',
    'workspace_member_key_create_wins_removal_race',
    'workspace_member_race_key_revoked_before_remove_first',
    'workspace_member_removal_wins_key_create_race',
    'waitForBlockedWorkspaceMemberRequests',
    'pg_blocking_pids(activity.pid)',
    'WITH RECURSIVE waiters(pid)',
    'Promise.allSettled(startedRequests)',
    'configureFetchProxy();',
    'workspace_members_active_key_blocks_bulk_remove',
    'workspace_members_blocker_preserves_batch',
    'workspace_members_remove_revokes_disabled_keys',
    'workspace_members_owner_is_preserved',
    'workspace_member_key_authenticates_before_delete',
    'workspace_delete_with_unrevoked_key_is_blocked_without_mutation',
    'default_workspace_delete_is_blocked',
    'workspace_delete_cascades_revoked_key',
    'workspace_delete_race_rejects_concurrent_key_insert',
    'workspace_delete_api_key_create_race_returns_404',
    'workspace_delete_api_key_update_race_returns_404_without_mutation',
    'dashboard_workspace_delete_api_key_update_race_returns_404_without_mutation',
    'workspace_key_disabled_scope_conflict_is_rejected_without_mutation',
    'workspace_not_found',
    'waitForBlockedApiKeyInsert',
    'dashboardSession: { cookie, keyHash: dashboardUpdateRaceKeyHash }',
    'api_key_workspace_id_workspace_id_fk',
    '23503',
    'pg_blocking_pids',
    'pg_backend_pid() = ANY(pg_blocking_pids(activity.pid))',
    'workspace_members_runtime_rows_are_removed',
    'managementKeyDeleteStatus',
    'remainingManagementKey',
    'remainingOwner',
    'remainingSessions',
  ],
  'workspace members executable backend facts',
)

requireIncludes(
  schema,
  [
    'workspaceId: text("workspace_id").references(() => workspace.id, {',
    'creatorUserId: text("creator_user_id").references(() => user.id, {',
    'onDelete: "cascade"',
    'onDelete: "set null"',
  ],
  'workspace API key schema foreign key',
)

requireIncludes(
  migration,
  [
    'ADD CONSTRAINT "api_key_workspace_id_workspace_id_fk"',
    'ON DELETE CASCADE',
    'NOT VALID',
    'UPDATE public."api_key" AS api_key_row',
    'VALIDATE CONSTRAINT "api_key_workspace_id_workspace_id_fk"',
  ],
  'workspace API key foreign key migration',
)
requireOrder(
  migration,
  [
    'ADD CONSTRAINT "api_key_workspace_id_workspace_id_fk"',
    'UPDATE public."api_key" AS api_key_row',
    'VALIDATE CONSTRAINT "api_key_workspace_id_workspace_id_fk"',
  ],
  'workspace API key migration safety order',
)

requireIncludes(
  creatorAttributionMigration,
  [
    'ADD COLUMN "creator_user_id" text',
    'SET "creator_user_id" = "user_id"',
    'ADD CONSTRAINT "api_key_creator_user_id_user_id_fk"',
    'ON DELETE SET NULL',
    'VALIDATE CONSTRAINT "api_key_creator_user_id_user_id_fk"',
  ],
  'API key creator attribution migration',
)

for (const runner of [migrationRunnerTs, migrationRunnerMjs]) {
  requireIncludes(
    runner,
    [
      '0063_api_key_workspace_foreign_key.sql',
      '0064_api_key_creator_user_id.sql',
    ],
    'workspace API key migration runner registration',
  )
}

if (failures.length > 0) {
  console.error('Workspace members backend facts contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log('Workspace members backend facts contract passed.')

function read(path: string) {
  if (!existsSync(path)) {
    failures.push(`${path} is missing`)
    return ''
  }

  return readFileSync(path, 'utf8')
}

function requireIncludes(contents: string, needles: Array<string>, label: string) {
  for (const needle of needles) {
    if (!containsSourceFragment(contents, needle)) {
      failures.push(`${label} is missing ${JSON.stringify(needle)}`)
    }
  }
}

function requireMatches(contents: string, patterns: Array<RegExp>, label: string) {
  for (const pattern of patterns) {
    if (!pattern.test(contents)) {
      failures.push(`${label} is missing semantic match ${pattern}`)
    }
  }
}

function requireOrder(contents: string, needles: Array<string>, label: string) {
  let previousIndex = -1
  for (const needle of needles) {
    const index = contents.indexOf(needle)
    if (index <= previousIndex) {
      failures.push(`${label} is out of order at ${JSON.stringify(needle)}`)
      return
    }
    previousIndex = index
  }
}
