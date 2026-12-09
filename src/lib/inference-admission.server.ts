import { getWorkspaceBudgetWindowStart } from '#/lib/workspace-budget'
import { sql } from 'drizzle-orm'
import type { db } from '#/db'
import { openAIError } from '#/lib/gateway-core/openai-compatible'
import { isModelAllowedByPolicy } from '#/lib/ai/models'

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]
export class InferenceAdmissionLimitError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    readonly resetSeconds = 60,
    readonly reason?: 'pending_cost' | 'missing_estimate',
  ) {
    super(reason === 'pending_cost'
      ? 'Inference cost is pending reconciliation. New requests are paused until the cost is verified.'
      : reason === 'missing_estimate'
        ? 'The request cost estimate is unavailable. Spending cannot be authorized until the estimate is verified.'
        : code === 'model_not_allowed'
          ? 'This API key is not allowed to use the selected model.'
          : 'Inference request exceeds the configured request or spending limit.')
    this.name = 'InferenceAdmissionLimitError'
  }
}
export function createInferenceAdmissionErrorResponse(error: InferenceAdmissionLimitError) {
  const response = openAIError(error.message, error.status, error.code, error.status === 403 ? 'permission_error' : error.status === 429 ? 'rate_limit_error' : 'billing_error')
  if (error.status === 429) response.headers.set('retry-after', String(error.resetSeconds))
  return response
}

export async function lockInferenceAdmission(tx: Transaction, apiKeyId: string) {
  const result = await tx.execute<{ workspace_id: string | null }>(sql`select workspace_id from api_key where id=${apiKeyId}`)
  // Only admission transactions use these locks. Stable ordering serializes
  // keys sharing a workspace without reversing existing financial row locks.
  const scopes = [`key:${apiKeyId}`, ...(result.rows[0]?.workspace_id ? [`workspace:${result.rows[0].workspace_id}`] : [])].sort()
  for (const scope of scopes) await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`inference-admission:${scope}`}, 0))`)
}

export type AdmissionKey = {
  id: string; workspaceId: string | null; allowedModels: string | null;
  requestsPerMinute: number | null; monthlyBudgetMicroUsd: number | null;
  budgetResetInterval: string | null; includeByokUsageInLimits: boolean;
}
export async function assertInferenceAdmission(tx: Transaction, input: {
  key: AdmissionKey; admissionId: string; estimatedCostMicroUsd: number | null;
  isByok: boolean; modelId?: string; now: Date; cachedRequest?: boolean;
}) {
  const {key, now} = input
  if (input.estimatedCostMicroUsd !== null && (!Number.isSafeInteger(input.estimatedCostMicroUsd) || input.estimatedCostMicroUsd < 0)) throw new TypeError('estimatedCostMicroUsd must be a non-negative integer or null')
  const allowedModels = (key.allowedModels ?? '').split(/[\n,]/).map(v => v.trim()).filter(Boolean)
  if (input.modelId && allowedModels.length && !isModelAllowedByPolicy(input.modelId, allowedModels)) throw new InferenceAdmissionLimitError('model_not_allowed', 403)
  const configured = Number(process.env.PER_KEY_REQUESTS_PER_MINUTE)
  const rpm = key.requestsPerMinute ?? (Number.isSafeInteger(configured) && configured > 0 ? configured : 60)
  const since = new Date(now.getTime() - 60_000)
  const result = await tx.execute<{count: number; oldest: Date | null}>(sql`
    select count(distinct coalesce(admission_id,id))::int as count, min(created_at) as oldest
    from api_key_token_reservation where api_key_id=${key.id} and created_at > ${since}
    and coalesce(admission_id,id) <> ${input.admissionId}`)
  if (result.rows[0].count >= rpm) {
    const oldest = result.rows[0].oldest
    throw new InferenceAdmissionLimitError('rate_limit_exceeded',429, oldest ? Math.max(1, Math.ceil((new Date(oldest).getTime()+60_000-now.getTime())/1000)) : 60)
  }
  // Cache reads consume RPM but authorize neither provider tokens nor money.
  if (input.cachedRequest) return
  const countsForKey = !input.isByok || key.includeByokUsageInLimits
  if (countsForKey && key.monthlyBudgetMicroUsd && key.monthlyBudgetMicroUsd > 0) {
    await assertBudget(tx, {scope:'key', id:key.id, since:budgetStart(key.budgetResetInterval ?? 'monthly', now), budget:key.monthlyBudgetMicroUsd, estimate:input.estimatedCostMicroUsd, includeByok:key.includeByokUsageInLimits})
  }
  if (key.workspaceId && !input.isByok) {
    const rows = await tx.execute<{daily_budget_micro_usd:number|null; weekly_budget_micro_usd:number|null; monthly_budget_micro_usd:number|null; lifetime_budget_micro_usd:number|null}>(sql`select daily_budget_micro_usd, weekly_budget_micro_usd, monthly_budget_micro_usd, lifetime_budget_micro_usd from workspace where id=${key.workspaceId}`)
    const workspace = rows.rows[0]
    if (workspace) for (const interval of ['daily','weekly','monthly','lifetime'] as const) {
      const budget = workspace[`${interval}_budget_micro_usd`]
      if (budget && budget > 0) await assertBudget(tx,{scope:'workspace',id:key.workspaceId,since:getWorkspaceBudgetWindowStart(interval,now) ?? new Date(0),budget,estimate:input.estimatedCostMicroUsd,includeByok:false})
    }
  }
}
function budgetStart(interval:string, now:Date) {
  const start = new Date(now)
  if(interval === 'lifetime') return new Date(0)
  if(interval === 'daily') {start.setHours(0,0,0,0); return start}
  start.setDate(start.getDate()-(interval === 'weekly' ? 7 : 30)); return start
}
async function assertBudget(tx:Transaction, input:{scope:'key'|'workspace';id:string;since:Date;budget:number;estimate:number|null;includeByok:boolean}) {
  const usageScope = input.scope === 'key' ? sql`u.api_key_id=${input.id}` : sql`u.workspace_id=${input.id}`
  const holdScope = input.scope === 'key' ? sql`r.api_key_id=${input.id}` : sql`r.workspace_id=${input.id}`
  // One statement snapshot makes the handoff from a hold to durable usage
  // atomic to readers. A settled token reservation alone never releases money.
  const totals = await tx.execute<{cost:string;unknown:number}>(sql`
    select coalesce(sum(cost),0)::text as cost, coalesce(sum(unknown),0)::int as unknown from (
      select coalesce(sum(u.cost_micro_usd),0) as cost, count(*) filter(where u.cost_micro_usd is null) as unknown
      from usage_event u where ${usageScope} and u.created_at >= ${input.since} and (${input.includeByok} or not u.is_byok)
      union all
      select coalesce(sum(r.estimated_cost_micro_usd),0) as cost,
        count(*) filter(where r.estimated_cost_micro_usd is null or r.state='pending_reconciliation') as unknown
      from api_key_token_reservation r left join usage_event u on u.id=r.generation_id
      where ${holdScope} and r.created_at >= ${input.since} and (${input.includeByok} or not r.is_byok)
        and r.state <> 'released' and (r.state <> 'settled' or r.generation_id is not null)
        and (u.id is null or r.state='pending_reconciliation')
    ) totals`)
  const total = totals.rows[0]
  const code = input.scope === 'key' ? 'key_monthly_budget_exceeded' : 'workspace_budget_exceeded'
  // Keep existing status/codes for clients, but distinguish an unresolved cost
  // from an exhausted budget: raising a limit cannot reconcile missing usage.
  if (total.unknown > 0) throw new InferenceAdmissionLimitError(code, 402, 60, 'pending_cost')
  if (input.estimate === null) throw new InferenceAdmissionLimitError(code, 402, 60, 'missing_estimate')
  if (Number(total.cost) + input.estimate > input.budget) throw new InferenceAdmissionLimitError(code, 402)
}
