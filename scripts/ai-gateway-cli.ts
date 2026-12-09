import { pathToFileURL } from 'node:url'

import { parseGatewayCliActivityResponse } from '../src/lib/gateway-cli-activity'
import { parseGatewayCliAppsResponse } from '../src/lib/gateway-cli-apps'
import { createGatewayCliAuthSmokePreflight } from '../src/lib/gateway-cli-auth-smoke-preflight'
import {
  fetchGatewayCliAutomationNextInput,
  GatewayCliAutomationNextInputError,
} from '../src/lib/gateway-cli-automation-next-input'
import {
  buildGatewayCliBillingAlertsPath,
  parseGatewayCliBillingAlertsResponse,
} from '../src/lib/gateway-cli-billing-alerts'
import {
  fetchGatewayCliBillingGuardrails,
  GatewayCliBillingGuardrailsError,
} from '../src/lib/gateway-cli-billing-guardrails'
import {
  fetchGatewayCliBillingKeyRiskPlan,
  GatewayCliBillingKeyRiskPlanError,
} from '../src/lib/gateway-cli-billing-key-risk-plan'
import { createGatewayCliBillingProductionPreflight } from '../src/lib/gateway-cli-billing-production-preflight'
import {
  buildGatewayCliBillingInvestigationPath,
  parseGatewayCliBillingInvestigationResponse,
} from '../src/lib/gateway-cli-billing-investigation'
import {
  buildGatewayCliBillingLedgerPath,
  parseGatewayCliBillingLedgerResponse,
} from '../src/lib/gateway-cli-billing-ledger'
import {
  buildGatewayCliBillingReceiptsPath,
  parseGatewayCliBillingReceiptsResponse,
} from '../src/lib/gateway-cli-billing-receipts'
import {
  buildGatewayCliBillingSettingsPath,
  parseGatewayCliBillingSettingsResponse,
} from '../src/lib/gateway-cli-billing-settings'
import {
  buildGatewayCliBillingStatusPath,
  parseGatewayCliBillingStatusResponse,
} from '../src/lib/gateway-cli-billing-status'
import {
  buildGatewayCliByokPath,
  GatewayCliByokQueryError,
  parseGatewayCliByokQuery,
  parseGatewayCliByokResponse,
} from '../src/lib/gateway-cli-byok'
import {parseGatewayCliAppsDailyResponse} from '../src/lib/gateway-cli-apps-daily'
import {buildGatewayCliAppsDailyPath,GatewayCliAppsDailyQueryError,parseGatewayCliAppsDailyQuery} from '../src/lib/gateway-cli-apps-daily-query'
import { buildGatewayCliAppsPath, GatewayCliAppsQueryError, parseGatewayCliAppsQuery } from '../src/lib/gateway-cli-apps-query'
import {
  buildGatewayCliActivityPath,
  GatewayCliActivityQueryError,
  parseGatewayCliActivityQuery,
} from '../src/lib/gateway-cli-activity-query'
import { GatewayCliConfigError, readGatewayCliConfig } from '../src/lib/gateway-cli-config'
import {
  GatewayCliCacheAnalyticsRequestError,
  queryGatewayCliCacheAnalytics,
} from '../src/lib/gateway-cli-cache-analytics'
import { parseGatewayCliCreditsResponse } from '../src/lib/gateway-cli-credits'
import {
  GatewayCliAutomationRuntimeManifestRequestError,
  queryGatewayCliAutomationRuntimeManifest,
} from '../src/lib/gateway-cli-automation-runtime-manifest'
import {
  fetchGatewayCliAutomationWorkOrder,
  GatewayCliAutomationWorkOrderError,
} from '../src/lib/gateway-cli-automation-work-order'
import {
  fetchGatewayCliAutomationRuntimeBlockers,
  GatewayCliAutomationRuntimeBlockersError,
} from '../src/lib/gateway-cli-automation-runtime-blockers'
import {
  GatewayCliAutomationRemediationPlanError,
  runGatewayCliAutomationRemediationPlan,
} from '../src/lib/gateway-cli-automation-remediation-plan'
import { parseGatewayCliCurrentKeyResponse } from '../src/lib/gateway-cli-current-key'
import { inspectGatewayCliDoctor } from '../src/lib/gateway-cli-doctor'
import { parseGatewayCliGenerationResponse } from '../src/lib/gateway-cli-generation'
import { buildGatewayCliHealthPath, parseGatewayCliHealthResponse } from '../src/lib/gateway-cli-health'
import { gatewayCliHelp } from '../src/lib/gateway-cli-help'
import { parseGatewayCliGuardrailsResponse } from '../src/lib/gateway-cli-guardrails'
import {
  buildGatewayCliGuardrailDetailPath,
  GatewayCliGuardrailDetailArgumentsError,
  parseGatewayCliGuardrailDetailArguments,
  parseGatewayCliGuardrailDetailResponse,
} from '../src/lib/gateway-cli-guardrail-detail'
import {
  buildGatewayCliGuardrailKeyAssignmentsPath,
  GatewayCliGuardrailKeyAssignmentsArgumentsError,
  parseGatewayCliGuardrailKeyAssignmentsArguments,
  parseGatewayCliGuardrailKeyAssignmentsResponse,
} from '../src/lib/gateway-cli-guardrail-key-assignments'
import {
  buildGatewayCliGuardrailMemberAssignmentsPath,
  GatewayCliGuardrailMemberAssignmentsArgumentsError,
  parseGatewayCliGuardrailMemberAssignmentsArguments,
  parseGatewayCliGuardrailMemberAssignmentsResponse,
} from '../src/lib/gateway-cli-guardrail-member-assignments'
import {
  buildGatewayCliGuardrailsPath,
  GatewayCliGuardrailsQueryError,
  parseGatewayCliGuardrailsQuery,
} from '../src/lib/gateway-cli-guardrails-query'
import {parseGatewayCliIncidentsResponse} from '../src/lib/gateway-cli-incidents'
import {buildGatewayCliIncidentsPath,GatewayCliIncidentsQueryError,parseGatewayCliIncidentsQuery} from '../src/lib/gateway-cli-incidents-query'
import { parseGatewayCliKeysResponse } from '../src/lib/gateway-cli-keys'
import { parseGatewayCliModelsResponse } from '../src/lib/gateway-cli-models'
import {
  buildGatewayCliChatCapabilitiesPath,
  parseGatewayCliChatCapabilitiesResponse,
} from '../src/lib/gateway-cli-chat-capabilities'
import {
  buildGatewayCliChatBalancePath,
  parseGatewayCliChatBalanceResponse,
} from '../src/lib/gateway-cli-chat-balance'
import {
  buildGatewayCliChatSettingsPath,
  GatewayCliChatSettingsQueryError,
  parseGatewayCliChatSettingsQuery,
  parseGatewayCliChatSettingsResponse,
} from '../src/lib/gateway-cli-chat-settings'
import {
  buildGatewayCliChatRoomsSummaryPath,
  GatewayCliChatRoomsSummaryQueryError,
  parseGatewayCliChatRoomsSummaryQuery,
  parseGatewayCliChatRoomsSummaryResponse,
} from '../src/lib/gateway-cli-chat-rooms-summary'
import {
  buildGatewayCliChatServerToolsPath,
  parseGatewayCliChatServerToolsResponse,
} from '../src/lib/gateway-cli-chat-server-tools'
import {
  buildGatewayCliOnboardingReadinessPath,
  parseGatewayCliOnboardingReadinessResponse,
} from '../src/lib/gateway-cli-onboarding-readiness'
import {
  buildGatewayCliOnboardingStatePath,
  parseGatewayCliOnboardingStateResponse,
} from '../src/lib/gateway-cli-onboarding-state'
import {
  buildGatewayCliOrganizationMembersPath,
  GatewayCliOrganizationMembersArgumentsError,
  parseGatewayCliOrganizationMembersArguments,
  parseGatewayCliOrganizationMembersResponse,
} from '../src/lib/gateway-cli-organization-members'
import {
  buildGatewayCliModelCountPath,
  parseGatewayCliModelCountResponse,
} from '../src/lib/gateway-cli-model-count'
import {
  buildGatewayCliModelsPath,
  GatewayCliModelsQueryError,
  parseGatewayCliModelsQuery,
} from '../src/lib/gateway-cli-models-query'
import { parseGatewayCliProvidersResponse } from '../src/lib/gateway-cli-providers'
import {
  GatewayCliProviderPreflightError,
  runGatewayCliProviderPreflight,
} from '../src/lib/gateway-cli-provider-preflight'
import {
  buildGatewayCliProviderHealthPath,
  parseGatewayCliProviderHealthResponse,
} from '../src/lib/gateway-cli-provider-health'
import {
  buildGatewayCliObservabilityAuditPath,
  GatewayCliObservabilityAuditQueryError,
  parseGatewayCliObservabilityAuditQuery,
  parseGatewayCliObservabilityAuditResponse,
} from '../src/lib/gateway-cli-observability-audit'
import {
  buildGatewayCliObservabilityDeliveriesPath,
  GatewayCliObservabilityDeliveriesArgumentsError,
  parseGatewayCliObservabilityDeliveriesArguments,
  parseGatewayCliObservabilityDeliveriesResponse,
} from '../src/lib/gateway-cli-observability-deliveries'
import {
  buildGatewayCliObservabilityDestinationsPath,
  parseGatewayCliObservabilityDestinationsResponse,
} from '../src/lib/gateway-cli-observability-destinations'
import {
  buildGatewayCliObservabilityDestinationPath,
  GatewayCliObservabilityDestinationArgumentsError,
  parseGatewayCliObservabilityDestinationArguments,
  parseGatewayCliObservabilityDestinationResponse,
} from '../src/lib/gateway-cli-observability-destination'
import {
  buildGatewayCliObservabilityDeletePath,
  buildGatewayCliObservabilityDeleteRequestInit,
  GatewayCliObservabilityDeleteArgumentsError,
  parseGatewayCliObservabilityDeleteArguments,
  parseGatewayCliObservabilityDeleteResponse,
} from '../src/lib/gateway-cli-observability-delete'
import {
  buildGatewayCliObservabilityTogglePath,
  buildGatewayCliObservabilityToggleRequestInit,
  GatewayCliObservabilityToggleArgumentsError,
  parseGatewayCliObservabilityToggleArguments,
  parseGatewayCliObservabilityToggleResponse,
} from '../src/lib/gateway-cli-observability-toggle'
import { parseGatewayCliProviderChannelsResponse } from '../src/lib/gateway-cli-provider-channels'
import {
  buildGatewayCliPresetDetailPath,
  GatewayCliPresetDetailArgumentsError,
  parseGatewayCliPresetDetailArguments,
  parseGatewayCliPresetDetailResponse,
} from '../src/lib/gateway-cli-preset-detail'
import {
  buildGatewayCliPresetsPath,
  GatewayCliPresetsQueryError,
  parseGatewayCliPresetsQuery,
  parseGatewayCliPresetsResponse,
} from '../src/lib/gateway-cli-presets'
import {
  buildGatewayCliPresetVersionsPath,
  GatewayCliPresetVersionsArgumentsError,
  parseGatewayCliPresetVersionsArguments,
  parseGatewayCliPresetVersionsResponse,
} from '../src/lib/gateway-cli-preset-versions'
import {
  buildGatewayCliPresetVersionDetailPath,
  GatewayCliPresetVersionDetailArgumentsError,
  parseGatewayCliPresetVersionDetailArguments,
  parseGatewayCliPresetVersionDetailResponse,
} from '../src/lib/gateway-cli-preset-version-detail'
import {
  buildGatewayCliProviderChannelsPath,
  GatewayCliProviderChannelsQueryError,
  parseGatewayCliProviderChannelsQuery,
} from '../src/lib/gateway-cli-provider-channels-query'
import {parseGatewayCliProvidersDailyResponse} from '../src/lib/gateway-cli-providers-daily'
import {buildGatewayCliProvidersDailyPath,GatewayCliProvidersDailyQueryError,parseGatewayCliProvidersDailyQuery} from '../src/lib/gateway-cli-providers-daily-query'
import { parseGatewayCliRankingsResponse } from '../src/lib/gateway-cli-rankings'
import {
  buildGatewayCliReadinessPath,
  parseGatewayCliReadinessResponse,
} from '../src/lib/gateway-cli-readiness'
import { buildGatewayCliRankingsPath, GatewayCliRankingsQueryError, parseGatewayCliRankingsQuery } from '../src/lib/gateway-cli-rankings-query'
import {
  buildGatewayCliRoutingFilterReasonsPath,
  parseGatewayCliRoutingFilterReasonsResponse,
} from '../src/lib/gateway-cli-routing-filter-reasons'
import {buildGatewayCliStatusPath,parseGatewayCliStatusResponse} from '../src/lib/gateway-cli-status'
import { parseGatewayCliWorkspacesResponse } from '../src/lib/gateway-cli-workspaces'
import {
  fetchGatewayCliZdrWorkspaceStatus,
  GatewayCliZdrError,
} from '../src/lib/gateway-cli-zdr'
import {
  buildGatewayCliWorkspacesPath,
  GatewayCliWorkspacesQueryError,
  parseGatewayCliWorkspacesQuery,
} from '../src/lib/gateway-cli-workspaces-query'
import {
  buildGatewayCliWorkspaceBudgetsPath,
  GatewayCliWorkspaceBudgetsArgumentsError,
  parseGatewayCliWorkspaceBudgetsArguments,
  parseGatewayCliWorkspaceBudgetsResponse,
} from '../src/lib/gateway-cli-workspace-budgets'
import {
  buildGatewayCliWorkspaceDetailPath,
  GatewayCliWorkspaceDetailArgumentsError,
  parseGatewayCliWorkspaceDetailArguments,
  parseGatewayCliWorkspaceDetailResponse,
} from '../src/lib/gateway-cli-workspace-detail'
import {
  buildGatewayCliWorkspaceMembersPath,
  GatewayCliWorkspaceMembersArgumentsError,
  parseGatewayCliWorkspaceMembersArguments,
  parseGatewayCliWorkspaceMembersResponse,
} from '../src/lib/gateway-cli-workspace-members'

type CliResult = Readonly<{ exitCode: number; output: unknown }>

export async function runGatewayCli(input: {
  args: string[]
  environment: NodeJS.ProcessEnv
  fetchImpl?: typeof fetch
}): Promise<CliResult> {
  try {
    if (
      input.args.length === 0
      || (input.args.length === 1 && ['help', '--help'].includes(input.args[0] ?? ''))
    ) {
      return {
        exitCode: 0,
        output: {
          object: 'gateway_cli_help',
          commands: gatewayCliHelp.commands.map(({ syntax }) => syntax.split(' ')[0]),
        },
      }
    }
    const command = parseArgs(input.args)
    if (command.name === 'doctor') {
      const output = inspectGatewayCliDoctor(input.environment)
      return { exitCode: output.ready ? 0 : 1, output }
    }
    if (command.name === 'auth-smoke-preflight') {
      const output = createGatewayCliAuthSmokePreflight(input.environment)
      return { exitCode: output.status === 'ready' ? 0 : 1, output }
    }
    if (command.name === 'billing-production-preflight') {
      const output = createGatewayCliBillingProductionPreflight(input.environment)
      return { exitCode: output.status === 'ready' ? 0 : 1, output }
    }
    const config = readGatewayCliConfig(input.environment)
    if (command.name === 'automation-runtime-manifest') {
      const output = await queryGatewayCliAutomationRuntimeManifest({
        environment: input.environment,
        fetchImpl: input.fetchImpl ?? fetch,
      })
      return { exitCode: 0, output }
    }
    if (command.name === 'automation-runtime-blockers') {
      const output = await fetchGatewayCliAutomationRuntimeBlockers({
        apiKey: config.apiKey,
        baseUrl: config.baseUrl,
        fetchImpl: input.fetchImpl ?? fetch,
      })
      return { exitCode: output.blocker_count === 0 ? 0 : 1, output }
    }
    if (command.name === 'automation-remediation-plan') {
      const output = await runGatewayCliAutomationRemediationPlan({
        apiKey: config.apiKey,
        baseUrl: config.baseUrl,
        fetchImpl: input.fetchImpl ?? fetch,
      })
      return { exitCode: output.summary.blockerCount === 0 ? 0 : 1, output }
    }
    if (command.name === 'automation-next-input') {
      const output = await fetchGatewayCliAutomationNextInput({
        apiKey: config.apiKey,
        baseUrl: config.baseUrl,
        fetchImpl: input.fetchImpl ?? fetch,
      })
      return { exitCode: 0, output }
    }
    if (command.name === 'automation-work-order') {
      const output = await fetchGatewayCliAutomationWorkOrder({
        apiKey: config.apiKey,
        baseUrl: config.baseUrl,
        fetchImpl: input.fetchImpl ?? fetch,
      })
      return { exitCode: output.statusCounts.blocked === 0 ? 0 : 1, output }
    }
    if (command.name === 'billing-guardrails') {
      const output = await fetchGatewayCliBillingGuardrails({
        apiKey: config.apiKey,
        baseUrl: config.baseUrl,
        fetchImpl: input.fetchImpl ?? fetch,
      })
      return { exitCode: 0, output }
    }
    if (command.name === 'billing-key-remediation-plan') {
      const output = await fetchGatewayCliBillingKeyRiskPlan({
        apiKey: config.apiKey,
        baseUrl: config.baseUrl,
        fetchImpl: input.fetchImpl ?? fetch,
      })
      return { exitCode: 0, output }
    }
    if (command.name === 'cache-analytics') {
      const output = await queryGatewayCliCacheAnalytics({
        environment: input.environment,
        fetchImpl: input.fetchImpl ?? fetch,
      })
      return { exitCode: 0, output }
    }
    if (command.name === 'zdr') {
      const output = await fetchGatewayCliZdrWorkspaceStatus({
        apiKey: config.apiKey,
        baseUrl: config.baseUrl,
        fetchImpl: input.fetchImpl ?? fetch,
      })
      return { exitCode: 0, output }
    }
    if (command.name === 'provider-preflight') {
      const output = await runGatewayCliProviderPreflight({
        apiKey: config.apiKey,
        baseUrl: config.baseUrl,
        fetchImpl: input.fetchImpl ?? fetch,
      })
      return { exitCode: output.status === 'ready' ? 0 : 1, output }
    }
    const path = command.name === 'workspace'
      ? buildGatewayCliWorkspaceDetailPath({ workspace: command.workspace })
      : command.name === 'organization-members'
        ? buildGatewayCliOrganizationMembersPath({
            limit: command.limit,
            offset: command.offset,
          })
      : command.name === 'byok'
        ? buildGatewayCliByokPath({
            limit: command.limit,
            offset: command.offset,
            provider: command.provider,
            workspaceId: command.workspaceId,
          })
      : command.name === 'guardrail-key-assignments'
      ? buildGatewayCliGuardrailKeyAssignmentsPath({ id: command.id })
      : command.name === 'guardrail-member-assignments'
        ? buildGatewayCliGuardrailMemberAssignmentsPath({ id: command.id })
      : command.name === 'workspace-members'
        ? buildGatewayCliWorkspaceMembersPath({ workspace: command.workspace })
      : command.name === 'preset-version'
      ? buildGatewayCliPresetVersionDetailPath({
          slug: command.slug,
          version: command.version,
        })
      : command.name === 'preset'
      ? buildGatewayCliPresetDetailPath({ slug: command.slug })
      : command.name === 'presets'
        ? buildGatewayCliPresetsPath({
            limit: command.limit,
            offset: command.offset,
            query: command.query,
            status: command.status,
          })
      : command.name === 'preset-versions'
          ? buildGatewayCliPresetVersionsPath({
              limit: command.limit,
              offset: command.offset,
              slug: command.slug,
            })
      : command.name === 'workspace-budgets'
        ? buildGatewayCliWorkspaceBudgetsPath({ workspace: command.workspace })
      : command.name === 'guardrail'
        ? buildGatewayCliGuardrailDetailPath({ id: command.id })
      : command.name === 'observability-audit'
      ? buildGatewayCliObservabilityAuditPath({
          ...(command.action===undefined?{}:{action:command.action}),
          ...(command.destinationId===undefined?{}:{destinationId:command.destinationId}),
          limit:command.limit,
          offset:command.offset,
          workspaceId:command.workspaceId,
        })
      : command.name === 'observability-deliveries'
        ? buildGatewayCliObservabilityDeliveriesPath(command)
      : command.name === 'observability-destinations'
        ? buildGatewayCliObservabilityDestinationsPath()
      : command.name === 'observability-destination'
        ? buildGatewayCliObservabilityDestinationPath({id:command.id})
      : command.name === 'observability-destination-toggle'
        ? buildGatewayCliObservabilityTogglePath({enabled:command.enabled,id:command.id})
      : command.name === 'observability-destination-delete'
        ? buildGatewayCliObservabilityDeletePath({confirm:command.confirm,id:command.id})
      : command.name === 'chat-capabilities'
        ? buildGatewayCliChatCapabilitiesPath()
      : command.name === 'chat-balance'
        ? buildGatewayCliChatBalancePath()
      : command.name === 'chat-settings'
        ? buildGatewayCliChatSettingsPath(
            command.workspaceId === undefined
              ? {}
              : { workspaceId: command.workspaceId },
          )
      : command.name === 'routing-filter-reasons'
        ? buildGatewayCliRoutingFilterReasonsPath()
      : command.name === 'chat-server-tools'
        ? buildGatewayCliChatServerToolsPath()
      : command.name === 'provider-health'
        ? buildGatewayCliProviderHealthPath()
      : command.name === 'chat-rooms-summary'
        ? buildGatewayCliChatRoomsSummaryPath(
            command.workspaceId === undefined
              ? {}
              : { workspaceId: command.workspaceId },
          )
      : command.name === 'onboarding-readiness'
        ? buildGatewayCliOnboardingReadinessPath()
      : command.name === 'onboarding-state'
        ? buildGatewayCliOnboardingStatePath()
      : command.name === 'billing-alerts'
      ? buildGatewayCliBillingAlertsPath()
      : command.name === 'billing-investigation'
        ? buildGatewayCliBillingInvestigationPath()
      : command.name === 'billing-ledger'
        ? buildGatewayCliBillingLedgerPath()
      : command.name === 'billing-receipts'
        ? buildGatewayCliBillingReceiptsPath()
      : command.name === 'billing-settings'
        ? buildGatewayCliBillingSettingsPath()
      : command.name === 'billing-status'
        ? buildGatewayCliBillingStatusPath()
      : command.name === 'health'
      ? buildGatewayCliHealthPath()
      : command.name === 'readiness'
        ? buildGatewayCliReadinessPath()
      : command.name === 'status'
        ? buildGatewayCliStatusPath()
      : command.name === 'incidents'
        ? buildGatewayCliIncidentsPath(command)
      : command.name === 'workspaces'
        ? buildGatewayCliWorkspacesPath(command)
      : command.name === 'provider-channels'
        ? buildGatewayCliProviderChannelsPath({})
      : command.name === 'guardrails'
        ? buildGatewayCliGuardrailsPath(command)
      : command.name === 'apps-daily'
      ? buildGatewayCliAppsDailyPath(command)
      : command.name === 'providers-daily'
        ? buildGatewayCliProvidersDailyPath(command)
      : command.name === 'apps'
      ? buildGatewayCliAppsPath(command)
      : command.name === 'rankings'
        ? buildGatewayCliRankingsPath(command)
      : command.name === 'activity'
      ? buildGatewayCliActivityPath(command)
      : command.name === 'models'
        ? buildGatewayCliModelsPath(command)
      : command.name === 'model-count'
        ? buildGatewayCliModelCountPath()
      : command.name === 'keys'
        ? `keys?limit=${command.limit}&offset=0`
        : command.name === 'generation'
          ? `generation?id=${encodeURIComponent(command.id)}`
          : command.name
    const requestUrl = [
      'health',
      'readiness',
      'chat-capabilities',
      'chat-balance',
      'chat-settings',
      'routing-filter-reasons',
      'chat-server-tools',
      'provider-health',
      'chat-rooms-summary',
      'onboarding-readiness',
      'onboarding-state',
      'billing-alerts',
      'billing-investigation',
      'billing-ledger',
      'billing-receipts',
      'observability-audit',
      'observability-deliveries',
      'observability-destinations',
      'observability-destination',
      'observability-destination-toggle',
      'observability-destination-delete',
      'preset',
      'preset-version',
      'presets',
      'preset-versions',
      'workspace-budgets',
      'workspace-members',
      'workspace',
      'organization-members',
      'byok',
      'guardrail',
      'guardrail-key-assignments',
      'guardrail-member-assignments',
      'billing-settings',
      'billing-status',
      'status',
      'incidents',
      'workspaces',
      'provider-channels',
      'guardrails',
      'model-count',
    ].includes(command.name)
      ? new URL(path, config.baseUrl).toString()
      : ['apps','rankings','apps-daily','providers-daily'].includes(command.name)
        ? `${config.baseUrl.replace(/\/v1$/, '')}/${path.replace(/^\//, '')}`
      : `${config.baseUrl}/${path}`
    const mutationInit = command.name === 'observability-destination-toggle'
      ? buildGatewayCliObservabilityToggleRequestInit({enabled:command.enabled,id:command.id})
      : command.name === 'observability-destination-delete'
        ? buildGatewayCliObservabilityDeleteRequestInit()
        : undefined
    const response = await (input.fetchImpl ?? fetch)(requestUrl, {
      ...mutationInit,
      headers: {
        authorization: `Bearer ${config.apiKey}`,
        ...mutationInit?.headers,
      },
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok && !(command.name === 'readiness' && response.status === 503)) {
      return failure('gateway_response_error', response.status)
    }

    const text = await response.text()
    if (text.length > 5_000_000) return failure('response_too_large')
    let value: unknown
    try {
      value = JSON.parse(text)
    } catch {
      return failure('invalid_gateway_response')
    }
    try {
      if (command.name === 'readiness') {
        const output = parseGatewayCliReadinessResponse(value)
        return { exitCode: output.status === 'unavailable' ? 1 : 0, output }
      }
      const output = command.name === 'workspace'
        ? parseGatewayCliWorkspaceDetailResponse(value)
        : command.name === 'organization-members'
          ? parseGatewayCliOrganizationMembersResponse(value, {
              limit: command.limit,
              offset: command.offset,
            })
        : command.name === 'byok'
          ? parseGatewayCliByokResponse(value, {
              limit: command.limit,
              offset: command.offset,
              provider: command.provider,
              workspaceId: command.workspaceId,
            })
        : command.name === 'guardrail-key-assignments'
        ? parseGatewayCliGuardrailKeyAssignmentsResponse(value)
        : command.name === 'guardrail-member-assignments'
          ? parseGatewayCliGuardrailMemberAssignmentsResponse(value)
        : command.name === 'workspace-members'
          ? parseGatewayCliWorkspaceMembersResponse(value)
        : command.name === 'preset-version'
        ? parseGatewayCliPresetVersionDetailResponse(value)
        : command.name === 'preset'
        ? parseGatewayCliPresetDetailResponse(value)
        : command.name === 'presets'
          ? parseGatewayCliPresetsResponse(value, command)
        : command.name === 'preset-versions'
          ? parseGatewayCliPresetVersionsResponse(value, command)
        : command.name === 'workspace-budgets'
          ? parseGatewayCliWorkspaceBudgetsResponse(value)
        : command.name === 'guardrail'
          ? parseGatewayCliGuardrailDetailResponse(value)
        : command.name === 'observability-audit'
        ? parseGatewayCliObservabilityAuditResponse(value)
        : command.name === 'observability-deliveries'
          ? parseGatewayCliObservabilityDeliveriesResponse(value, command)
        : command.name === 'observability-destinations'
          ? parseGatewayCliObservabilityDestinationsResponse(value)
        : command.name === 'observability-destination'
          ? parseGatewayCliObservabilityDestinationResponse(value)
        : command.name === 'observability-destination-toggle'
          ? parseGatewayCliObservabilityToggleResponse(value)
        : command.name === 'observability-destination-delete'
          ? parseGatewayCliObservabilityDeleteResponse(value, {confirm:command.confirm,id:command.id})
        : command.name === 'chat-capabilities'
          ? parseGatewayCliChatCapabilitiesResponse(value)
        : command.name === 'chat-balance'
          ? parseGatewayCliChatBalanceResponse(value)
        : command.name === 'chat-settings'
          ? parseGatewayCliChatSettingsResponse(value)
        : command.name === 'routing-filter-reasons'
          ? parseGatewayCliRoutingFilterReasonsResponse(value)
        : command.name === 'chat-server-tools'
          ? parseGatewayCliChatServerToolsResponse(value)
        : command.name === 'provider-health'
          ? parseGatewayCliProviderHealthResponse(value)
        : command.name === 'chat-rooms-summary'
          ? parseGatewayCliChatRoomsSummaryResponse(value)
        : command.name === 'onboarding-readiness'
          ? parseGatewayCliOnboardingReadinessResponse(value)
        : command.name === 'onboarding-state'
          ? parseGatewayCliOnboardingStateResponse(value)
        : command.name === 'billing-alerts'
        ? parseGatewayCliBillingAlertsResponse(value)
        : command.name === 'billing-investigation'
          ? parseGatewayCliBillingInvestigationResponse(value)
        : command.name === 'billing-ledger'
          ? parseGatewayCliBillingLedgerResponse(value)
        : command.name === 'billing-receipts'
          ? parseGatewayCliBillingReceiptsResponse(value)
        : command.name === 'billing-settings'
          ? parseGatewayCliBillingSettingsResponse(value)
        : command.name === 'billing-status'
          ? parseGatewayCliBillingStatusResponse(value)
        : command.name === 'health'
        ? parseGatewayCliHealthResponse(value)
        : command.name === 'status'
          ? parseGatewayCliStatusResponse(value)
          : command.name === 'incidents'
            ? parseGatewayCliIncidentsResponse(value, command.limit)
        : command.name === 'workspaces'
          ? parseGatewayCliWorkspacesResponse(value, command.limit)
        : command.name === 'provider-channels'
          ? parseGatewayCliProviderChannelsResponse(value)
        : command.name === 'guardrails'
          ? parseGatewayCliGuardrailsResponse(value, command.limit)
        : command.name === 'apps-daily'
          ? parseGatewayCliAppsDailyResponse(value, command.limit)
          : command.name === 'providers-daily'
            ? parseGatewayCliProvidersDailyResponse(value, command.limit)
        : command.name === 'apps'
          ? parseGatewayCliAppsResponse(value, command.limit)
          : command.name === 'rankings'
            ? parseGatewayCliRankingsResponse(value, command.limit)
        : command.name === 'models'
          ? parseGatewayCliModelsResponse(value, command.limit)
        : command.name === 'model-count'
          ? parseGatewayCliModelCountResponse(value)
          : command.name === 'activity'
            ? parseGatewayCliActivityResponse(value, command.limit)
            : command.name === 'keys'
              ? parseGatewayCliKeysResponse(value, command.limit)
              : command.name === 'providers'
                ? parseGatewayCliProvidersResponse(value, command.limit)
                : command.name === 'key'
                  ? parseGatewayCliCurrentKeyResponse(value)
              : command.name === 'generation'
                    ? parseGatewayCliGenerationResponse(value)
                    : parseGatewayCliCreditsResponse(value)
      return {
        exitCode: 0,
        output,
      }
    } catch {
      return failure('invalid_gateway_response')
    }
  } catch (error) {
    if (error instanceof GatewayCliConfigError) return failure(error.code)
    if (error instanceof GatewayCliAutomationRuntimeManifestRequestError) return failure(error.code)
    if (error instanceof GatewayCliAutomationRuntimeBlockersError) return failure(error.code)
    if (error instanceof GatewayCliAutomationRemediationPlanError) return failure(error.code)
    if (error instanceof GatewayCliAutomationNextInputError) return failure(error.code)
    if (error instanceof GatewayCliAutomationWorkOrderError) return failure(error.code)
    if (error instanceof GatewayCliBillingGuardrailsError) return failure(error.code)
    if (error instanceof GatewayCliBillingKeyRiskPlanError) return failure(error.code)
    if (error instanceof GatewayCliCacheAnalyticsRequestError) return failure(error.code)
    if (error instanceof GatewayCliProviderPreflightError) return failure(error.code)
    if (error instanceof GatewayCliZdrError) return failure(error.code, error.status ?? undefined)
    if (error instanceof GatewayCliActivityQueryError) return failure(error.code)
    if (error instanceof GatewayCliAppsQueryError) return failure(error.code)
    if (error instanceof GatewayCliAppsDailyQueryError) return failure(error.code)
    if (error instanceof GatewayCliByokQueryError) return failure(error.code)
    if (error instanceof GatewayCliChatSettingsQueryError) return failure(error.code)
    if (error instanceof GatewayCliChatRoomsSummaryQueryError) return failure(error.code)
    if (error instanceof GatewayCliModelsQueryError) return failure(error.code)
    if (error instanceof GatewayCliObservabilityAuditQueryError) return failure(error.code)
    if (error instanceof GatewayCliObservabilityDeliveriesArgumentsError) return failure(error.code)
    if (error instanceof GatewayCliObservabilityDestinationArgumentsError) return failure(error.code)
    if (error instanceof GatewayCliObservabilityToggleArgumentsError) return failure(error.code)
    if (error instanceof GatewayCliObservabilityDeleteArgumentsError) return failure(error.code)
    if (error instanceof GatewayCliPresetDetailArgumentsError) return failure(error.code)
    if (error instanceof GatewayCliPresetVersionDetailArgumentsError) return failure(error.code)
    if (error instanceof GatewayCliPresetsQueryError) return failure(error.code)
    if (error instanceof GatewayCliPresetVersionsArgumentsError) return failure(error.code)
    if (error instanceof GatewayCliWorkspaceBudgetsArgumentsError) return failure(error.code)
    if (error instanceof GatewayCliWorkspaceMembersArgumentsError) return failure(error.code)
    if (error instanceof GatewayCliWorkspaceDetailArgumentsError) return failure(error.code)
    if (error instanceof GatewayCliOrganizationMembersArgumentsError) return failure(error.code)
    if (error instanceof GatewayCliGuardrailDetailArgumentsError) return failure(error.code)
    if (error instanceof GatewayCliGuardrailKeyAssignmentsArgumentsError) return failure(error.code)
    if (error instanceof GatewayCliGuardrailMemberAssignmentsArgumentsError) return failure(error.code)
    if (error instanceof GatewayCliIncidentsQueryError) return failure(error.code)
    if (error instanceof GatewayCliWorkspacesQueryError) return failure(error.code)
    if (error instanceof GatewayCliProviderChannelsQueryError) return failure(error.code)
    if (error instanceof GatewayCliGuardrailsQueryError) return failure(error.code)
    if (error instanceof GatewayCliRankingsQueryError) return failure(error.code)
    if (error instanceof GatewayCliProvidersDailyQueryError) return failure(error.code)
    if (error instanceof CliArgumentError) return failure(error.code)
    return failure('request_failed')
  }
}

function parseArgs(args: string[]):
  | Readonly<{ name: 'auth-smoke-preflight' }>
  | Readonly<{ name: 'automation-next-input' }>
  | Readonly<{ name: 'automation-remediation-plan' }>
  | Readonly<{ name: 'automation-runtime-blockers' }>
  | Readonly<{ name: 'automation-runtime-manifest' }>
  | Readonly<{ name: 'automation-work-order' }>
  | Readonly<{ limit: number; name: 'apps'; startDate?: string; endDate?: string }>
  | Readonly<{ limit: number; name: 'apps-daily'; startDate?: string; endDate?: string }>
  | Readonly<{ name: 'billing-alerts' }>
  | Readonly<{ name: 'billing-guardrails' }>
  | Readonly<{ name: 'billing-key-remediation-plan' }>
  | Readonly<{ name: 'billing-production-preflight' }>
  | Readonly<{ name: 'chat-capabilities' }>
  | Readonly<{ name: 'chat-balance' }>
  | Readonly<{ name: 'chat-settings'; workspaceId?: string }>
  | Readonly<{ name: 'routing-filter-reasons' }>
  | Readonly<{ name: 'chat-server-tools' }>
  | Readonly<{ name: 'provider-health' }>
  | Readonly<{ name: 'chat-rooms-summary'; workspaceId?: string }>
  | Readonly<{ name: 'onboarding-readiness' }>
  | Readonly<{ name: 'onboarding-state' }>
  | Readonly<{ name: 'billing-investigation' }>
  | Readonly<{ name: 'billing-ledger' }>
  | Readonly<{ name: 'billing-receipts' }>
  | Readonly<{ name: 'billing-settings' }>
  | Readonly<{ name: 'billing-status' }>
  | Readonly<{ name: 'cache-analytics' }>
  | Readonly<{ limit: number; name: 'byok'; offset: number; provider?: string; workspaceId?: string }>
  | Readonly<{ name: 'credits' }>
  | Readonly<{ name: 'doctor' }>
  | Readonly<{ id: string; name: 'generation' }>
  | Readonly<{ name: 'health' }>
  | Readonly<{ id: string; name: 'guardrail' }>
  | Readonly<{ id: string; name: 'guardrail-key-assignments' }>
  | Readonly<{ id: string; name: 'guardrail-member-assignments' }>
  | Readonly<{ limit: number; offset: number; name: 'guardrails'; workspaceId?: string }>
  | Readonly<{ limit: number; offset: number; name: 'incidents'; provider?: string; status?: 'active' | 'resolved' }>
  | Readonly<{ name: 'key' }>
  | Readonly<{ date?: string; limit: number; name: 'activity' }>
  | Readonly<{ limit: number; name: 'keys' }>
  | Readonly<{ name: 'model-count' }>
  | Readonly<{ action?: 'created'|'enabled'|'disabled'|'deleted'; destinationId?: string; limit: number; offset: number; name: 'observability-audit'; workspaceId: string }>
  | Readonly<{ destinationId: string; limit: number; offset: number; name: 'observability-deliveries' }>
  | Readonly<{ name: 'observability-destinations' }>
  | Readonly<{ id: string; name: 'observability-destination' }>
  | Readonly<{ enabled: boolean; id: string; name: 'observability-destination-toggle' }>
  | Readonly<{ confirm: string; id: string; name: 'observability-destination-delete' }>
  | Readonly<{ limit: number; name: 'organization-members'; offset: number }>
  | Readonly<{
    inputModality?: 'text' | 'image' | 'file' | 'audio' | 'video'
    limit: number
    name: 'models'
    provider?: string
  }>
  | Readonly<{ limit: number; name: 'providers' }>
  | Readonly<{ name: 'preset'; slug: string }>
  | Readonly<{ name: 'preset-version'; slug: string; version: number }>
  | Readonly<{ limit: number; name: 'presets'; offset: number; query?: string; status?: 'active' | 'disabled' | 'archived' }>
  | Readonly<{ limit: number; name: 'preset-versions'; offset: number; slug: string }>
  | Readonly<{ name: 'provider-channels' }>
  | Readonly<{ name: 'provider-preflight' }>
  | Readonly<{ limit: number; name: 'providers-daily'; startDate?: string; endDate?: string }>
  | Readonly<{ limit: number; name: 'rankings'; startDate?: string; endDate?: string }>
  | Readonly<{ name: 'readiness' }>
  | Readonly<{ name: 'status' }>
  | Readonly<{ limit: number; offset: number; name: 'workspaces' }>
  | Readonly<{ name: 'workspace'; workspace: string }>
  | Readonly<{ name: 'workspace-budgets'; workspace: string }>
  | Readonly<{ name: 'workspace-members'; workspace: string }>
  | Readonly<{ name: 'zdr' }> {
  if (args[0] === 'auth-smoke-preflight' && args.length === 1) return { name: 'auth-smoke-preflight' }
  if (args[0] === 'automation-next-input' && args.length === 1) return { name: 'automation-next-input' }
  if (args[0] === 'automation-runtime-manifest' && args.length === 1) return { name: 'automation-runtime-manifest' }
  if (args[0] === 'automation-runtime-blockers' && args.length === 1) return { name: 'automation-runtime-blockers' }
  if (args[0] === 'automation-remediation-plan' && args.length === 1) return { name: 'automation-remediation-plan' }
  if (args[0] === 'automation-work-order' && args.length === 1) return { name: 'automation-work-order' }
  if (args[0] === 'doctor' && args.length === 1) return { name: 'doctor' }
  if (args[0] === 'chat-capabilities' && args.length === 1) return { name: 'chat-capabilities' }
  if (args[0] === 'chat-balance' && args.length === 1) return { name: 'chat-balance' }
  if (args[0] === 'chat-settings') return { name: 'chat-settings', ...parseGatewayCliChatSettingsQuery(args.slice(1)) }
  if (args[0] === 'routing-filter-reasons' && args.length === 1) return { name: 'routing-filter-reasons' }
  if (args[0] === 'chat-server-tools' && args.length === 1) return { name: 'chat-server-tools' }
  if (args[0] === 'provider-health' && args.length === 1) return { name: 'provider-health' }
  if (args[0] === 'chat-rooms-summary') return { name: 'chat-rooms-summary', ...parseGatewayCliChatRoomsSummaryQuery(args.slice(1)) }
  if (args[0] === 'onboarding-readiness' && args.length === 1) return { name: 'onboarding-readiness' }
  if (args[0] === 'onboarding-state' && args.length === 1) return { name: 'onboarding-state' }
  if (args[0] === 'billing-alerts' && args.length === 1) return { name: 'billing-alerts' }
  if (args[0] === 'billing-guardrails' && args.length === 1) return { name: 'billing-guardrails' }
  if (args[0] === 'billing-key-remediation-plan' && args.length === 1) return { name: 'billing-key-remediation-plan' }
  if (args[0] === 'billing-production-preflight' && args.length === 1) return { name: 'billing-production-preflight' }
  if (args[0] === 'billing-investigation' && args.length === 1) return { name: 'billing-investigation' }
  if (args[0] === 'billing-ledger' && args.length === 1) return { name: 'billing-ledger' }
  if (args[0] === 'billing-receipts' && args.length === 1) return { name: 'billing-receipts' }
  if (args[0] === 'billing-settings' && args.length === 1) return { name: 'billing-settings' }
  if (args[0] === 'billing-status' && args.length === 1) return { name: 'billing-status' }
  if (args[0] === 'cache-analytics' && args.length === 1) return { name: 'cache-analytics' }
  if (args[0] === 'health' && args.length === 1) return { name: 'health' }
  if (args[0] === 'readiness' && args.length === 1) return { name: 'readiness' }
  if (args[0] === 'credits' && args.length === 1) return { name: 'credits' }
  if (args[0] === 'key' && args.length === 1) return { name: 'key' }
  if (args[0] === 'status' && args.length === 1) return {name: 'status'}
  if (args[0] === 'model-count' && args.length === 1) return { name: 'model-count' }
  if (args[0] === 'provider-preflight' && args.length === 1) return { name: 'provider-preflight' }
  if (args[0] === 'zdr' && args.length === 1) return { name: 'zdr' }
  if (args[0] === 'byok') {
    return { name: 'byok', ...parseGatewayCliByokQuery(args.slice(1)) }
  }
  if (args[0] === 'organization-members') {
    return { name: 'organization-members', ...parseGatewayCliOrganizationMembersArguments(args.slice(1)) }
  }
  if (args[0] === 'observability-audit') {
    return { name: 'observability-audit', ...parseGatewayCliObservabilityAuditQuery(args.slice(1)) }
  }
  if (args[0] === 'observability-deliveries') {
    return { name: 'observability-deliveries', ...parseGatewayCliObservabilityDeliveriesArguments(args.slice(1)) }
  }
  if (args[0] === 'observability-destinations' && args.length === 1) {
    return { name: 'observability-destinations' }
  }
  if (args[0] === 'observability-destination') {
    return {name:'observability-destination',...parseGatewayCliObservabilityDestinationArguments(args.slice(1))}
  }
  if (args[0] === 'observability-destination-toggle') {
    return {
      name: 'observability-destination-toggle',
      ...parseGatewayCliObservabilityToggleArguments(args.slice(1)),
    }
  }
  if (args[0] === 'observability-destination-delete') {
    return {
      name: 'observability-destination-delete',
      ...parseGatewayCliObservabilityDeleteArguments(args.slice(1)),
    }
  }
  if (args[0] === 'preset-version') {
    return { name: 'preset-version', ...parseGatewayCliPresetVersionDetailArguments(args.slice(1)) }
  }
  if (args[0] === 'preset') {
    return { name: 'preset', ...parseGatewayCliPresetDetailArguments(args.slice(1)) }
  }
  if (args[0] === 'presets') {
    return { name: 'presets', ...parseGatewayCliPresetsQuery(args.slice(1)) }
  }
  if (args[0] === 'preset-versions') {
    return { name: 'preset-versions', ...parseGatewayCliPresetVersionsArguments(args.slice(1)) }
  }
  if (args[0] === 'incidents') {
    return {name: 'incidents', ...parseGatewayCliIncidentsQuery(args.slice(1))}
  }
  if (args[0] === 'workspace-budgets') {
    return { name: 'workspace-budgets', ...parseGatewayCliWorkspaceBudgetsArguments(args.slice(1)) }
  }
  if (args[0] === 'workspace-members') {
    return { name: 'workspace-members', ...parseGatewayCliWorkspaceMembersArguments(args.slice(1)) }
  }
  if (args[0] === 'workspace') {
    return { name: 'workspace', ...parseGatewayCliWorkspaceDetailArguments(args.slice(1)) }
  }
  if (args[0] === 'workspaces') {
    return { name: 'workspaces', ...parseGatewayCliWorkspacesQuery(args.slice(1)) }
  }
  if (args[0] === 'provider-channels') {
    return { name: 'provider-channels', ...parseGatewayCliProviderChannelsQuery(args.slice(1)) }
  }
  if (args[0] === 'guardrail') {
    return { name: 'guardrail', ...parseGatewayCliGuardrailDetailArguments(args.slice(1)) }
  }
  if (args[0] === 'guardrail-key-assignments') {
    return { name: 'guardrail-key-assignments', ...parseGatewayCliGuardrailKeyAssignmentsArguments(args.slice(1)) }
  }
  if (args[0] === 'guardrail-member-assignments') {
    return { name: 'guardrail-member-assignments', ...parseGatewayCliGuardrailMemberAssignmentsArguments(args.slice(1)) }
  }
  if (args[0] === 'guardrails') {
    return { name: 'guardrails', ...parseGatewayCliGuardrailsQuery(args.slice(1)) }
  }
  if (args[0] === 'activity') {
    return { name: 'activity', ...parseGatewayCliActivityQuery(args.slice(1)) }
  }
  if (args[0] === 'apps') {
    return { name: 'apps', ...parseGatewayCliAppsQuery(args.slice(1)) }
  }
  if (args[0] === 'apps-daily') {
    return {name: 'apps-daily', ...parseGatewayCliAppsDailyQuery(args.slice(1))}
  }
  if (args[0] === 'providers-daily') {
    return {name: 'providers-daily', ...parseGatewayCliProvidersDailyQuery(args.slice(1))}
  }
  if (args[0] === 'rankings') {
    return { name: 'rankings', ...parseGatewayCliRankingsQuery(args.slice(1)) }
  }
  if (args[0] === 'models') {
    return { name: 'models', ...parseGatewayCliModelsQuery(args.slice(1)) }
  }
  if (args[0] === 'generation') {
    const id = args[2]
    if (
      args.length !== 3
      || args[1] !== '--id'
      || !id
      || id.length > 200
      || /[\u0000-\u001f\u007f]/.test(id)
    ) throw new CliArgumentError('invalid_arguments')
    return { id, name: 'generation' }
  }
  if (args[0] !== 'keys' && args[0] !== 'providers') {
    throw new CliArgumentError(args.length === 0 ? 'command_required' : 'invalid_arguments')
  }
  const name = args[0]
  if (args.length === 1) return { limit: 20, name }
  if (args.length !== 3 || args[1] !== '--limit' || !/^\d+$/.test(args[2] ?? '')) {
    throw new CliArgumentError('invalid_arguments')
  }
  const limit = Number(args[2])
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new CliArgumentError('invalid_arguments')
  }
  return { limit, name }
}

class CliArgumentError extends Error {
  constructor(readonly code: 'command_required' | 'invalid_arguments') {
    super(code)
  }
}

function failure(code: string, status?: number): CliResult {
  return {
    exitCode: 1,
    output: { error: { code, ...(status === undefined ? {} : { status }) } },
  }
}

async function main() {
  const result = await runGatewayCli({ args: process.argv.slice(2), environment: process.env })
  process.stdout.write(`${JSON.stringify(result.output)}\n`)
  process.exitCode = result.exitCode
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
