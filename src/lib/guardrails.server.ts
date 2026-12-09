import { randomUUID } from 'node:crypto'

import { and, count, eq, inArray, isNull } from 'drizzle-orm'

import { db } from '#/db'
import {
  apiKey,
  guardrail,
  guardrailKeyAssignment,
  guardrailMemberAssignment,
  workspace,
} from '#/db/schema'
import { gatewayProviders } from '#/lib/ai/providers'
import type { ProviderId } from '#/lib/ai/models'
import { applyGuardrailBuiltinRedaction } from '#/lib/guardrail-builtin-redaction'
import { evaluateGuardrailBuiltinBlocks } from '#/lib/guardrail-builtins'
import { evaluateGuardrailBuiltinFlags } from '#/lib/guardrail-content-flag'
import { applyGuardrailContentRedaction } from '#/lib/guardrail-content-redaction'
import { ensureDefaultWorkspaceForUser } from '#/lib/workspaces.server'

type GuardrailRow = typeof guardrail.$inferSelect
type GuardrailInsert = typeof guardrail.$inferInsert
type KeyAssignmentRow = typeof guardrailKeyAssignment.$inferSelect
type MemberAssignmentRow = typeof guardrailMemberAssignment.$inferSelect

export type GuardrailWriteInput = {
  allowed_models?: unknown
  allowed_providers?: unknown
  content_filter_builtins?: unknown
  content_filters?: unknown
  description?: unknown
  enforce_zdr?: unknown
  enforce_zdr_anthropic?: unknown
  enforce_zdr_google?: unknown
  enforce_zdr_openai?: unknown
  enforce_zdr_other?: unknown
  enforce_zdr_xai?: unknown
  ignored_models?: unknown
  ignored_providers?: unknown
  limit_usd?: unknown
  name?: unknown
  reset_interval?: unknown
  workspace_id?: unknown
}

type GuardrailListInput = {
  limit?: number
  offset?: number
  workspaceId?: string | null
}
type GuardrailScalarPatch = Partial<
  Pick<
    GuardrailInsert,
    | 'allowedModels'
    | 'allowedProviders'
    | 'contentFilterBuiltins'
    | 'contentFilters'
    | 'description'
    | 'enforceZdrAnthropic'
    | 'enforceZdrGoogle'
    | 'enforceZdrOpenai'
    | 'enforceZdrOther'
    | 'enforceZdrXai'
    | 'ignoredModels'
    | 'ignoredProviders'
    | 'limitMicroUsd'
    | 'name'
    | 'resetInterval'
  >
>
type GuardrailCreatePatch = GuardrailScalarPatch &
  Pick<GuardrailInsert, 'name' | 'workspaceId'>
type GuardrailUpdatePatch = GuardrailScalarPatch & { workspaceId?: string }
type GuardrailNormalizationError = { error: string }
type GuardrailNormalizationResult<T> =
  | { value: T }
  | GuardrailNormalizationError
type NormalizedValue<T> = GuardrailNormalizationResult<T>
export type OpenRouterGuardrailRuntimeDecision = {
  code:
    | 'guardrail_content_blocked'
    | 'guardrail_input_too_large'
    | 'guardrail_model_ignored'
    | 'guardrail_model_not_allowed'
    | 'guardrail_provider_ignored'
    | 'guardrail_provider_not_allowed'
    | 'guardrail_request_limit_exceeded'
    | 'guardrail_zdr_required'
  guardrailId: string
  guardrailName: string
  message: string
}

export type OpenRouterGuardrailRedactionResult = Readonly<{
  changed: boolean
  redactionCount: number
  texts: ReadonlyArray<string>
}>

// Runtime content enforcement blocks custom patterns and deterministic built-in
// PII matches, and custom redact patterns are applied to provider-bound text.
// High-confidence prompt-injection flags are counted as aggregate-only audit
// evidence. Built-in redaction and external classifier integrations remain
// control-plane only until their mutation and failure semantics are defined.
type ContentFilterRule = {
  action: string
  label: string | null
  pattern: string
}

const GUARDRAIL_INTERVALS = new Set(['daily', 'weekly', 'monthly'])
const CONTENT_FILTER_ACTIONS = new Set(['redact', 'block'])
const BUILTIN_FILTER_ACTIONS = new Set(['redact', 'block', 'flag'])
const BUILTIN_FILTER_SLUGS = new Set([
  'email',
  'phone',
  'ssn',
  'credit-card',
  'ip-address',
  'person-name',
  'address',
  'regex-prompt-injection',
])
const PII_FILTER_SLUGS = new Set([...BUILTIN_FILTER_SLUGS].filter((slug) => slug !== 'regex-prompt-injection'))

export async function listOpenRouterGuardrailsForUser(
  userId: string,
  input: GuardrailListInput = {},
) {
  const workspaceId =
    input.workspaceId ?? (await ensureDefaultWorkspaceForUser(userId)).id
  const limit = clampInteger(input.limit ?? 50, 1, 100)
  const offset = Math.max(0, input.offset ?? 0)
  const where = and(
    eq(guardrail.userId, userId),
    eq(guardrail.workspaceId, workspaceId),
    isNull(guardrail.deletedAt),
  )
  const [total] = await db.select({ value: count() }).from(guardrail).where(where)
  const rows = await db.select().from(guardrail).where(where).limit(limit).offset(offset)

  return {
    data: rows.map(formatOpenRouterGuardrail),
    has_more: offset + rows.length < (total?.value ?? 0),
    limit,
    offset,
    total_count: total?.value ?? 0,
  }
}

export async function createOpenRouterGuardrailForUser(
  userId: string,
  input: GuardrailWriteInput,
) {
  // This module is the control plane: it persists policies and assignments in
  // OpenRouter-compatible shapes. Runtime enforcement stays in the request
  // pipeline so billing, routing, and audit decisions happen atomically.
  const normalized = await normalizeGuardrailInput(userId, input, {
    requireName: true,
  })

  if (hasNormalizationError(normalized)) {
    return normalized
  }

  const id = randomUUID()
  const now = new Date()

  await db.insert(guardrail).values({
    ...normalized.value,
    createdAt: now,
    id,
    updatedAt: null,
    userId,
  })

  const row = await getGuardrailRowForUser(userId, id)
  return { data: formatOpenRouterGuardrail(row!) }
}

export async function getOpenRouterGuardrailForUser(userId: string, id: string) {
  const row = await getGuardrailRowForUser(userId, id)
  return row ? { data: formatOpenRouterGuardrail(row) } : null
}

export async function updateOpenRouterGuardrailForUser(
  userId: string,
  id: string,
  input: GuardrailWriteInput,
) {
  const existing = await getGuardrailRowForUser(userId, id)

  if (!existing) {
    return null
  }

  const normalized = await normalizeGuardrailInput(userId, input, {
    existing,
    requireName: false,
  })

  if (hasNormalizationError(normalized)) {
    return normalized
  }

  await db
    .update(guardrail)
    .set({ ...normalized.value, updatedAt: new Date() })
    .where(and(eq(guardrail.id, id), eq(guardrail.userId, userId), isNull(guardrail.deletedAt)))

  const row = await getGuardrailRowForUser(userId, id)
  return { data: formatOpenRouterGuardrail(row!) }
}

export async function deleteOpenRouterGuardrailForUser(userId: string, id: string) {
  const existing = await getGuardrailRowForUser(userId, id)

  if (!existing) {
    return null
  }

  await db
    .update(guardrail)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(guardrail.id, id), eq(guardrail.userId, userId)))

  return { deleted: true as const }
}

export async function listOpenRouterGuardrailKeyAssignmentsForUser(
  userId: string,
  input: { guardrailId?: string; limit?: number; offset?: number } = {},
) {
  const result = await selectKeyAssignmentRows(userId, input)

  if (!result) {
    return null
  }

  return {
    data: result.rows.map(formatOpenRouterKeyAssignment),
    has_more: result.offset + result.rows.length < result.total,
    limit: result.limit,
    offset: result.offset,
    total_count: result.total,
  }
}

export async function assignOpenRouterGuardrailKeysForUser(
  userId: string,
  guardrailId: string,
  keyHashes: Array<string>,
) {
  const existing = await getGuardrailRowForUser(userId, guardrailId)

  if (!existing) {
    return null
  }

  const normalized = normalizeIds(keyHashes, 'key_hashes')
  if ('error' in normalized) return normalized

  const validKeyHashes = await selectOwnedKeyHashes(userId, normalized.value)
  if (validKeyHashes.length !== normalized.value.length) {
    return { error: 'All key_hashes must belong to active API keys for this account.' }
  }

  const existingAssignments = await db
    .select({ keyHash: guardrailKeyAssignment.keyHash })
    .from(guardrailKeyAssignment)
    .where(
      and(
        eq(guardrailKeyAssignment.userId, userId),
        eq(guardrailKeyAssignment.guardrailId, guardrailId),
        inArray(guardrailKeyAssignment.keyHash, normalized.value),
      ),
    )
  const existingHashes = new Set(existingAssignments.map((row) => row.keyHash))
  const rows = normalized.value
    .filter((keyHash) => !existingHashes.has(keyHash))
    .map((keyHash) => ({
      assignedBy: userId,
      createdAt: new Date(),
      guardrailId,
      id: randomUUID(),
      keyHash,
      userId,
    }))

  if (rows.length === 0) {
    return { assigned_count: 0 }
  }

  const insertedRows = await db
    .insert(guardrailKeyAssignment)
    .values(rows)
    .onConflictDoNothing()
    .returning({ id: guardrailKeyAssignment.id })

  return { assigned_count: insertedRows.length }
}

export async function removeOpenRouterGuardrailKeysForUser(
  userId: string,
  guardrailId: string,
  keyHashes: Array<string>,
) {
  const existing = await getGuardrailRowForUser(userId, guardrailId)

  if (!existing) {
    return null
  }

  const normalized = normalizeIds(keyHashes, 'key_hashes')
  if ('error' in normalized) return normalized

  const existingAssignments = await db
    .select({ keyHash: guardrailKeyAssignment.keyHash })
    .from(guardrailKeyAssignment)
    .where(
      and(
        eq(guardrailKeyAssignment.userId, userId),
        eq(guardrailKeyAssignment.guardrailId, guardrailId),
        inArray(guardrailKeyAssignment.keyHash, normalized.value),
      ),
    )
  const existingHashes = new Set(existingAssignments.map((row) => row.keyHash))

  if (existingHashes.size > 0) {
    await db
      .delete(guardrailKeyAssignment)
      .where(
        and(
          eq(guardrailKeyAssignment.userId, userId),
          eq(guardrailKeyAssignment.guardrailId, guardrailId),
          inArray(guardrailKeyAssignment.keyHash, [...existingHashes]),
        ),
      )
  }

  return { unassigned_count: existingHashes.size }
}

export async function listOpenRouterGuardrailMemberAssignmentsForUser(
  userId: string,
  input: { guardrailId?: string; limit?: number; offset?: number } = {},
) {
  const result = await selectMemberAssignmentRows(userId, input)

  if (!result) {
    return null
  }

  return {
    data: result.rows.map((row) => formatOpenRouterMemberAssignment(row, userId)),
    has_more: result.offset + result.rows.length < result.total,
    limit: result.limit,
    offset: result.offset,
    total_count: result.total,
  }
}

export async function assignOpenRouterGuardrailMembersForUser(
  userId: string,
  guardrailId: string,
  memberUserIds: Array<string>,
) {
  const existing = await getGuardrailRowForUser(userId, guardrailId)

  if (!existing) {
    return null
  }

  const normalized = normalizeIds(memberUserIds, 'member_user_ids')
  if ('error' in normalized) return normalized

  const existingAssignments = await db
    .select({ memberUserId: guardrailMemberAssignment.memberUserId })
    .from(guardrailMemberAssignment)
    .where(
      and(
        eq(guardrailMemberAssignment.userId, userId),
        eq(guardrailMemberAssignment.guardrailId, guardrailId),
        inArray(guardrailMemberAssignment.memberUserId, normalized.value),
      ),
    )
  const existingMemberIds = new Set(
    existingAssignments.map((row) => row.memberUserId),
  )
  const rows = normalized.value
    .filter((memberUserId) => !existingMemberIds.has(memberUserId))
    .map((memberUserId) => ({
      assignedBy: userId,
      createdAt: new Date(),
      guardrailId,
      id: randomUUID(),
      memberUserId,
      userId,
    }))

  if (rows.length === 0) {
    return { assigned_count: 0 }
  }

  const insertedRows = await db
    .insert(guardrailMemberAssignment)
    .values(rows)
    .onConflictDoNothing()
    .returning({ id: guardrailMemberAssignment.id })

  return { assigned_count: insertedRows.length }
}

export async function removeOpenRouterGuardrailMembersForUser(
  userId: string,
  guardrailId: string,
  memberUserIds: Array<string>,
) {
  const existing = await getGuardrailRowForUser(userId, guardrailId)

  if (!existing) {
    return null
  }

  const normalized = normalizeIds(memberUserIds, 'member_user_ids')
  if ('error' in normalized) return normalized

  const existingAssignments = await db
    .select({ memberUserId: guardrailMemberAssignment.memberUserId })
    .from(guardrailMemberAssignment)
    .where(
      and(
        eq(guardrailMemberAssignment.userId, userId),
        eq(guardrailMemberAssignment.guardrailId, guardrailId),
        inArray(guardrailMemberAssignment.memberUserId, normalized.value),
      ),
    )
  const existingMemberIds = new Set(
    existingAssignments.map((row) => row.memberUserId),
  )

  if (existingMemberIds.size > 0) {
    await db
      .delete(guardrailMemberAssignment)
      .where(
        and(
          eq(guardrailMemberAssignment.userId, userId),
          eq(guardrailMemberAssignment.guardrailId, guardrailId),
          inArray(guardrailMemberAssignment.memberUserId, [...existingMemberIds]),
        ),
      )
  }

  return { unassigned_count: existingMemberIds.size }
}

export function normalizeGuardrailInputForTest(
  input: GuardrailWriteInput,
  options: { requireName?: boolean } = {},
) {
  return normalizeGuardrailScalarInput(input, {
    requireName: options.requireName ?? false,
  })
}

export async function evaluateOpenRouterGuardrailsForRequest(input: {
  apiKeyHash?: string | null
  estimatedCostMicroUsd?: number
  modelId: string
  provider: ProviderId
  userId: string
}): Promise<OpenRouterGuardrailRuntimeDecision | null> {
  const rows = await listRuntimeGuardrailsForRequest(input)

  for (const row of rows) {
    const allowedModels = parseJsonStringArray(row.allowedModels)
    if (allowedModels && allowedModels.length > 0 && !allowedModels.includes(input.modelId)) {
      return createRuntimeDecision({
        code: 'guardrail_model_not_allowed',
        message: `Guardrail "${row.name}" does not allow model ${input.modelId}.`,
        row,
      })
    }

    const ignoredModels = parseJsonStringArray(row.ignoredModels)
    if (ignoredModels?.includes(input.modelId)) {
      return createRuntimeDecision({
        code: 'guardrail_model_ignored',
        message: `Guardrail "${row.name}" blocks model ${input.modelId}.`,
        row,
      })
    }

    const allowedProviders = parseJsonStringArray(row.allowedProviders)
    if (
      allowedProviders &&
      allowedProviders.length > 0 &&
      !allowedProviders.includes(input.provider)
    ) {
      return createRuntimeDecision({
        code: 'guardrail_provider_not_allowed',
        message: `Guardrail "${row.name}" does not allow provider ${input.provider}.`,
        row,
      })
    }

    const ignoredProviders = parseJsonStringArray(row.ignoredProviders)
    if (ignoredProviders?.includes(input.provider)) {
      return createRuntimeDecision({
        code: 'guardrail_provider_ignored',
        message: `Guardrail "${row.name}" blocks provider ${input.provider}.`,
        row,
      })
    }

    if (
      row.limitMicroUsd !== null &&
      input.estimatedCostMicroUsd !== undefined &&
      input.estimatedCostMicroUsd > row.limitMicroUsd
    ) {
      return createRuntimeDecision({
        code: 'guardrail_request_limit_exceeded',
        message: `Guardrail "${row.name}" request limit exceeded.`,
        row,
      })
    }

    if (readZdrRequiredForProvider(row, input.provider) && !isZdrProvider(input.provider)) {
      return createRuntimeDecision({
        code: 'guardrail_zdr_required',
        message: `Guardrail "${row.name}" requires a certified ZDR route for provider ${input.provider}.`,
        row,
      })
    }
  }

  return null
}

export async function evaluateOpenRouterGuardrailContentForRequest(input: {
  apiKeyHash?: string | null
  inputText: string
  userId: string
}): Promise<OpenRouterGuardrailRuntimeDecision | null> {
  // Skip the DB round-trip entirely when there is no text to inspect.
  if (!input.inputText) {
    return null
  }

  const rows = await listRuntimeGuardrailsForRequest(input)

  if (rows.length === 0) {
    return null
  }

  // Account-level prompt-injection allowlist: inputs that exactly match an
  // allowlisted phrase are exempt from content-filter blocks. Loaded once.
  const { getDataPolicyForUserId } = await import('#/lib/data-policy.server')
  const allowlist = (await getDataPolicyForUserId(input.userId)).promptInjectionAllowlist

  for (const row of rows) {
    const decision = evaluateGuardrailContentPolicies({
      allowlist,
      contentFilterBuiltins: row.contentFilterBuiltins,
      contentFilters: row.contentFilters,
      guardrailId: row.id,
      guardrailName: row.name,
      inputText: input.inputText,
    })
    if (decision) {
      return decision
    }
  }

  return null
}

/**
 * Applies configured custom redaction rules after block evaluation has passed.
 * The caller supplies only provider-bound text segments, so tool arguments and
 * non-text multimodal payloads never enter the mutation path.
 */
export async function redactOpenRouterGuardrailContentForRequest(input: {
  apiKeyHash?: string | null
  inputTexts: ReadonlyArray<string>
  userId: string
}): Promise<OpenRouterGuardrailRedactionResult> {
  if (input.inputTexts.length === 0) {
    return Object.freeze({ changed: false, redactionCount: 0, texts: Object.freeze([]) })
  }

  const rows = await listRuntimeGuardrailsForRequest(input)
  let redactionCount = 0
  let texts = [...input.inputTexts]

  for (const row of rows) {
    texts = texts.map((inputText) => {
      const custom = applyGuardrailContentRedaction({
        contentFilters: row.contentFilters,
        inputText,
      })
      redactionCount += custom.metadata.replacementCount
      const builtin = applyGuardrailBuiltinRedaction({
        contentFilterBuiltins: row.contentFilterBuiltins,
        inputText: custom.text,
      })
      redactionCount += builtin.redactionCount
      return builtin.text
    })
  }

  return Object.freeze({
    changed: texts.some((text, index) => text !== input.inputTexts[index]),
    redactionCount,
    texts: Object.freeze(texts),
  })
}

/** Returns aggregate-only flag evidence; no matched content or rule details. */
export async function countOpenRouterGuardrailFlagsForRequest(input: {
  apiKeyHash?: string | null
  inputText: string
  userId: string
}): Promise<number> {
  if (!input.inputText) return 0

  const rows = await listRuntimeGuardrailsForRequest(input)
  if (rows.length === 0) return 0

  const { getDataPolicyForUserId } = await import('#/lib/data-policy.server')
  const allowlist = (await getDataPolicyForUserId(input.userId)).promptInjectionAllowlist

  return rows.reduce((total, row) => total + evaluateGuardrailBuiltinFlags({
    allowlist,
    contentFilterBuiltins: row.contentFilterBuiltins,
    inputText: input.inputText,
  }).flagCount, 0)
}

/** Combines custom and deterministic built-in block policy without storage I/O. */
export function evaluateGuardrailContentPolicies(input: {
  allowlist?: ReadonlyArray<string>
  contentFilterBuiltins: string | null
  contentFilters: string | null
  guardrailId: string
  guardrailName: string
  inputText: string
}): OpenRouterGuardrailRuntimeDecision | null {
  const customDecision = evaluateGuardrailContentFilters(input)
  if (customDecision) return customDecision

  const builtin = evaluateGuardrailBuiltinBlocks(input)
  if (!builtin) return null

  return {
    code: 'guardrail_content_blocked',
    guardrailId: input.guardrailId,
    guardrailName: input.guardrailName,
    message: `Guardrail "${input.guardrailName}" blocked the request because the input matched the ${builtin.label} built-in filter.`,
  }
}

/**
 * Pure content-filter evaluation used by the request path and unit tests.
 * This evaluator handles only `block` filters; a matching pattern rejects the
 * request before redaction or provider dispatch. Invalid regexes are skipped
 * here, while the separate redaction boundary fails closed for malformed
 * redaction configuration.
 */
export function evaluateGuardrailContentFilters(input: {
  contentFilters: string | null
  guardrailId: string
  guardrailName: string
  inputText: string
  // Phrases the account has allowlisted; an input that exactly matches one
  // (case-insensitive) is exempt from content-filter blocks (OpenRouter's
  // prompt-injection allowlist semantics: case-insensitive, exact).
  allowlist?: ReadonlyArray<string>
}): OpenRouterGuardrailRuntimeDecision | null {
  const filters = parseContentFilterRules(input.contentFilters)
  if (!filters) {
    return null
  }

  const normalizedInput = input.inputText.trim().toLowerCase()
  const isAllowlisted = (input.allowlist ?? []).some(
    (phrase) => phrase.trim().toLowerCase() === normalizedInput && normalizedInput.length > 0,
  )

  for (const filter of filters) {
    if (filter.action !== 'block') {
      continue
    }
    let regex: RegExp
    try {
      regex = new RegExp(filter.pattern)
    } catch {
      continue
    }
    if (regex.test(input.inputText)) {
      // Exact-match allowlisted inputs bypass the block.
      if (isAllowlisted) {
        continue
      }
      const label = filter.label ? ` (${filter.label})` : ''
      return {
        code: 'guardrail_content_blocked',
        guardrailId: input.guardrailId,
        guardrailName: input.guardrailName,
        message: `Guardrail "${input.guardrailName}" blocked the request because the input matched a blocked content filter${label}.`,
      }
    }
  }

  return null
}

function parseContentFilterRules(value: string | null): Array<ContentFilterRule> | null {
  const parsed = parseJsonArray(value)
  if (!parsed) {
    return null
  }
  const rules: Array<ContentFilterRule> = []
  for (const entry of parsed) {
    if (
      isRecord(entry) &&
      typeof entry.action === 'string' &&
      typeof entry.pattern === 'string' &&
      entry.pattern.length > 0
    ) {
      rules.push({
        action: entry.action,
        label: typeof entry.label === 'string' ? entry.label : null,
        pattern: entry.pattern,
      })
    }
  }
  return rules.length > 0 ? rules : null
}

async function normalizeGuardrailInput(
  userId: string,
  input: GuardrailWriteInput,
  options: { requireName: true },
): Promise<GuardrailNormalizationResult<GuardrailCreatePatch>>
async function normalizeGuardrailInput(
  userId: string,
  input: GuardrailWriteInput,
  options: { existing: GuardrailRow; requireName: false },
): Promise<GuardrailNormalizationResult<GuardrailUpdatePatch>>
async function normalizeGuardrailInput(
  userId: string,
  input: GuardrailWriteInput,
  options: { existing?: GuardrailRow; requireName: boolean },
): Promise<GuardrailNormalizationResult<GuardrailCreatePatch | GuardrailUpdatePatch>> {
  const scalar = normalizeGuardrailScalarInput(input, options)
  if (hasNormalizationError(scalar)) return scalar

  if (input.workspace_id !== undefined) {
    if (typeof input.workspace_id !== 'string' || !input.workspace_id.trim()) {
      return { error: 'workspace_id must be a non-empty string.' }
    }
    const [row] = await db
      .select({ id: workspace.id })
      .from(workspace)
      .where(and(eq(workspace.id, input.workspace_id.trim()), eq(workspace.userId, userId)))
      .limit(1)
    if (!row) {
      return { error: 'Workspace not found.' }
    }
    return { value: { ...scalar.value, workspaceId: row.id } }
  }

  if (options.existing) {
    return { value: scalar.value }
  }

  const defaultWorkspace = await ensureDefaultWorkspaceForUser(userId)
  return { value: { ...scalar.value, workspaceId: defaultWorkspace.id } }
}

function normalizeGuardrailScalarInput(
  input: GuardrailWriteInput,
  options: { requireName: boolean },
): GuardrailNormalizationResult<GuardrailScalarPatch> {
  const value: GuardrailScalarPatch = {}

  if (input.name !== undefined || options.requireName) {
    const name = normalizeBoundedString(input.name, 1, 200, 'name')
    if (hasNormalizationError(name)) return name
    value.name = name.value
  }

  if (input.description !== undefined) {
    const description = normalizeNullableString(input.description, 1000, 'description')
    if (hasNormalizationError(description)) return description
    value.description = description.value
  }

  const arrayFields = [
    ['allowed_models', 'allowedModels'],
    ['ignored_models', 'ignoredModels'],
    ['allowed_providers', 'allowedProviders'],
    ['ignored_providers', 'ignoredProviders'],
  ] as const
  for (const [apiField, dbField] of arrayFields) {
    if (input[apiField] !== undefined) {
      const normalized = normalizeNullableStringArray(input[apiField], apiField)
      if (hasNormalizationError(normalized)) return normalized
      value[dbField] = normalized.value
    }
  }

  if (input.limit_usd !== undefined) {
    const limit = normalizeNullableUsd(input.limit_usd)
    if (hasNormalizationError(limit)) return limit
    value.limitMicroUsd = limit.value
  }

  if (input.reset_interval !== undefined) {
    const interval = normalizeResetInterval(input.reset_interval)
    if (hasNormalizationError(interval)) return interval
    value.resetInterval = interval.value
  }

  const fallbackZdr =
    typeof input.enforce_zdr === 'boolean' ? input.enforce_zdr : undefined
  const zdrFields = [
    ['enforce_zdr_anthropic', 'enforceZdrAnthropic'],
    ['enforce_zdr_google', 'enforceZdrGoogle'],
    ['enforce_zdr_openai', 'enforceZdrOpenai'],
    ['enforce_zdr_other', 'enforceZdrOther'],
    ['enforce_zdr_xai', 'enforceZdrXai'],
  ] as const
  for (const [apiField, dbField] of zdrFields) {
    if (input[apiField] !== undefined || fallbackZdr !== undefined) {
      const normalized = normalizeNullableBoolean(
        input[apiField] ?? fallbackZdr,
        apiField,
      )
      if (hasNormalizationError(normalized)) return normalized
      value[dbField] = normalized.value
    }
  }

  if (input.content_filters !== undefined) {
    const filters = normalizeContentFilters(input.content_filters)
    if (hasNormalizationError(filters)) return filters
    value.contentFilters = filters.value
  }

  if (input.content_filter_builtins !== undefined) {
    const filters = normalizeContentFilterBuiltins(input.content_filter_builtins)
    if (hasNormalizationError(filters)) return filters
    value.contentFilterBuiltins = filters.value
  }

  return { value }
}

async function listRuntimeGuardrailsForRequest(input: {
  apiKeyHash?: string | null
  userId: string
}) {
  const guardrailIds = new Set<string>()

  if (input.apiKeyHash) {
    const keyRows = await db
      .select({ guardrailId: guardrailKeyAssignment.guardrailId })
      .from(guardrailKeyAssignment)
      .where(
        and(
          eq(guardrailKeyAssignment.userId, input.userId),
          eq(guardrailKeyAssignment.keyHash, input.apiKeyHash),
        ),
      )

    for (const row of keyRows) {
      guardrailIds.add(row.guardrailId)
    }
  }

  const memberRows = await db
    .select({ guardrailId: guardrailMemberAssignment.guardrailId })
    .from(guardrailMemberAssignment)
    .where(
      and(
        eq(guardrailMemberAssignment.userId, input.userId),
        eq(guardrailMemberAssignment.memberUserId, input.userId),
      ),
    )

  for (const row of memberRows) {
    guardrailIds.add(row.guardrailId)
  }

  if (guardrailIds.size === 0) {
    return []
  }

  return db
    .select()
    .from(guardrail)
    .where(
      and(
        eq(guardrail.userId, input.userId),
        inArray(guardrail.id, [...guardrailIds]),
        isNull(guardrail.deletedAt),
      ),
    )
}

function createRuntimeDecision(input: {
  code: OpenRouterGuardrailRuntimeDecision['code']
  message: string
  row: GuardrailRow
}): OpenRouterGuardrailRuntimeDecision {
  return {
    code: input.code,
    guardrailId: input.row.id,
    guardrailName: input.row.name,
    message: input.message,
  }
}

function readZdrRequiredForProvider(row: GuardrailRow, provider: ProviderId) {
  if (provider === 'anthropic') return row.enforceZdrAnthropic === true
  if (provider === 'gemini') return row.enforceZdrGoogle === true
  if (provider === 'openai') return row.enforceZdrOpenai === true
  if (provider === 'xai') return row.enforceZdrXai === true
  return row.enforceZdrOther === true
}

function isZdrProvider(provider: ProviderId) {
  return gatewayProviders.some(
    (item) => item.id === provider && item.features.zeroDataRetention,
  )
}

function formatOpenRouterGuardrail(row: GuardrailRow) {
  return {
    allowed_models: parseJsonStringArray(row.allowedModels),
    allowed_providers: parseJsonStringArray(row.allowedProviders),
    content_filter_builtins: parseJsonArray(row.contentFilterBuiltins),
    content_filters: parseJsonArray(row.contentFilters),
    created_at: row.createdAt.toISOString(),
    description: row.description,
    enforce_zdr: null,
    enforce_zdr_anthropic: row.enforceZdrAnthropic,
    enforce_zdr_google: row.enforceZdrGoogle,
    enforce_zdr_openai: row.enforceZdrOpenai,
    enforce_zdr_other: row.enforceZdrOther,
    enforce_zdr_xai: row.enforceZdrXai,
    id: row.id,
    ignored_models: parseJsonStringArray(row.ignoredModels),
    ignored_providers: parseJsonStringArray(row.ignoredProviders),
    limit_usd:
      row.limitMicroUsd === null || row.limitMicroUsd === undefined
        ? null
        : row.limitMicroUsd / 1_000_000,
    name: row.name,
    reset_interval: row.resetInterval,
    updated_at: row.updatedAt?.toISOString() ?? null,
    workspace_id: row.workspaceId,
  }
}

async function getGuardrailRowForUser(userId: string, id: string) {
  const [row] = await db
    .select()
    .from(guardrail)
    .where(and(eq(guardrail.userId, userId), eq(guardrail.id, id), isNull(guardrail.deletedAt)))
    .limit(1)
  return row ?? null
}

async function selectKeyAssignmentRows(
  userId: string,
  input: { guardrailId?: string; limit?: number; offset?: number },
) {
  if (input.guardrailId && !(await getGuardrailRowForUser(userId, input.guardrailId))) {
    return null
  }

  const where = input.guardrailId
    ? and(
        eq(guardrailKeyAssignment.userId, userId),
        eq(guardrailKeyAssignment.guardrailId, input.guardrailId),
      )
    : eq(guardrailKeyAssignment.userId, userId)
  const limit = clampInteger(input.limit ?? 50, 1, 100)
  const offset = Math.max(0, input.offset ?? 0)
  const [total] = await db
    .select({ value: count() })
    .from(guardrailKeyAssignment)
    .where(where)
  const rows = await db
    .select({
      assignedBy: guardrailKeyAssignment.assignedBy,
      createdAt: guardrailKeyAssignment.createdAt,
      guardrailId: guardrailKeyAssignment.guardrailId,
      id: guardrailKeyAssignment.id,
      keyHash: guardrailKeyAssignment.keyHash,
      keyLast4: apiKey.keyLast4,
      keyName: apiKey.name,
      keyPrefix: apiKey.keyPrefix,
      userId: guardrailKeyAssignment.userId,
    })
    .from(guardrailKeyAssignment)
    .leftJoin(apiKey, eq(guardrailKeyAssignment.keyHash, apiKey.keyHash))
    .where(where)
    .limit(limit)
    .offset(offset)

  return { limit, offset, rows, total: total?.value ?? 0 }
}

async function selectMemberAssignmentRows(
  userId: string,
  input: { guardrailId?: string; limit?: number; offset?: number },
) {
  if (input.guardrailId && !(await getGuardrailRowForUser(userId, input.guardrailId))) {
    return null
  }

  const where = input.guardrailId
    ? and(
        eq(guardrailMemberAssignment.userId, userId),
        eq(guardrailMemberAssignment.guardrailId, input.guardrailId),
      )
    : eq(guardrailMemberAssignment.userId, userId)
  const limit = clampInteger(input.limit ?? 50, 1, 100)
  const offset = Math.max(0, input.offset ?? 0)
  const [total] = await db
    .select({ value: count() })
    .from(guardrailMemberAssignment)
    .where(where)
  const rows = await db
    .select()
    .from(guardrailMemberAssignment)
    .where(where)
    .limit(limit)
    .offset(offset)

  return { limit, offset, rows, total: total?.value ?? 0 }
}

async function selectOwnedKeyHashes(userId: string, keyHashes: Array<string>) {
  const rows = await db
    .select({ keyHash: apiKey.keyHash })
    .from(apiKey)
    .where(
      and(
        eq(apiKey.userId, userId),
        isNull(apiKey.revokedAt),
        inArray(apiKey.keyHash, keyHashes),
      ),
    )

  return rows.map((row) => row.keyHash)
}

function formatOpenRouterKeyAssignment(row: KeyAssignmentRow & {
  keyLast4?: string | null
  keyName?: string | null
  keyPrefix?: string | null
}) {
  return {
    assigned_by: row.assignedBy,
    created_at: row.createdAt.toISOString(),
    guardrail_id: row.guardrailId,
    id: row.id,
    key_hash: row.keyHash,
    key_label:
      row.keyPrefix && row.keyLast4 ? `${row.keyPrefix}...${row.keyLast4}` : row.keyHash.slice(0, 12),
    key_name: row.keyName ?? 'Unknown key',
  }
}

function formatOpenRouterMemberAssignment(row: MemberAssignmentRow, organizationId: string) {
  return {
    assigned_by: row.assignedBy,
    created_at: row.createdAt.toISOString(),
    guardrail_id: row.guardrailId,
    id: row.id,
    organization_id: organizationId,
    user_id: row.memberUserId,
  }
}

function normalizeIds(input: unknown, label: string): NormalizedValue<Array<string>> {
  if (!Array.isArray(input) || input.length < 1 || input.length > 100) {
    return { error: `${label} must contain between 1 and 100 strings.` }
  }

  const values = [...new Set(input.map((item) => (typeof item === 'string' ? item.trim() : '')))]
  if (values.some((item) => item.length < 1 || item.length > 160)) {
    return { error: `${label} entries must be non-empty strings up to 160 characters.` }
  }

  return { value: values }
}

function hasNormalizationError<T>(
  result: GuardrailNormalizationResult<T>,
): result is GuardrailNormalizationError {
  return 'error' in result
}

function normalizeBoundedString(
  input: unknown,
  minLength: number,
  maxLength: number,
  label: string,
): NormalizedValue<string> {
  if (typeof input !== 'string') {
    return { error: `${label} must be a string.` }
  }

  const value = input.trim()
  if (value.length < minLength || value.length > maxLength) {
    return { error: `${label} must be ${minLength}-${maxLength} characters.` }
  }

  return { value }
}

function normalizeNullableString(
  input: unknown,
  maxLength: number,
  label: string,
): NormalizedValue<string | null> {
  if (input === null) return { value: null }
  if (typeof input !== 'string') return { error: `${label} must be a string or null.` }
  const value = input.trim()
  return value.length <= maxLength
    ? { value: value || null }
    : { error: `${label} must be at most ${maxLength} characters.` }
}

function normalizeNullableStringArray(
  input: unknown,
  label: string,
): NormalizedValue<string | null> {
  if (input === null) return { value: null }
  if (!Array.isArray(input) || input.length < 1 || input.length > 200) {
    return { error: `${label} must be an array of 1-200 strings or null.` }
  }
  const values = [...new Set(input.map((item) => (typeof item === 'string' ? item.trim() : '')))]
  if (values.some((item) => item.length < 1 || item.length > 200)) {
    return { error: `${label} entries must be non-empty strings up to 200 characters.` }
  }
  return { value: JSON.stringify(values) }
}

function normalizeNullableUsd(input: unknown): NormalizedValue<number | null> {
  if (input === null) return { value: null }
  if (typeof input !== 'number' || !Number.isFinite(input) || input < 0) {
    return { error: 'limit_usd must be a non-negative number or null.' }
  }
  return { value: Math.round(input * 1_000_000) }
}

function normalizeResetInterval(input: unknown): NormalizedValue<string | null> {
  if (input === null) return { value: null }
  if (typeof input !== 'string' || !GUARDRAIL_INTERVALS.has(input)) {
    return { error: 'reset_interval must be daily, weekly, monthly, or null.' }
  }
  return { value: input }
}

function normalizeNullableBoolean(
  input: unknown,
  label: string,
): NormalizedValue<boolean | null> {
  if (input === null) return { value: null }
  if (typeof input !== 'boolean') return { error: `${label} must be a boolean or null.` }
  return { value: input }
}

function normalizeContentFilters(input: unknown): NormalizedValue<string | null> {
  if (input === null) return { value: null }
  if (!Array.isArray(input) || input.length > 50) {
    return { error: 'content_filters must be an array with at most 50 entries or null.' }
  }

  const normalized: Array<{
    action: string
    label: string | null
    pattern: string
  }> = []
  for (const entry of input) {
    if (!isRecord(entry)) return { error: 'content_filters entries must be objects.' }
    if (typeof entry.pattern !== 'string' || !entry.pattern) {
      return { error: 'content_filters[].pattern must be a non-empty string.' }
    }
    try {
      new RegExp(entry.pattern)
    } catch {
      return { error: 'content_filters[].pattern must be a valid regex.' }
    }
    if (typeof entry.action !== 'string' || !CONTENT_FILTER_ACTIONS.has(entry.action)) {
      return { error: 'content_filters[].action must be redact or block.' }
    }
    if (
      entry.label !== undefined &&
      entry.label !== null &&
      (typeof entry.label !== 'string' || entry.label.length > 100)
    ) {
      return { error: 'content_filters[].label must be a string up to 100 characters.' }
    }
    normalized.push({
      action: entry.action,
      label: typeof entry.label === 'string' ? entry.label : null,
      pattern: entry.pattern,
    })
  }

  return { value: JSON.stringify(normalized) }
}

function normalizeContentFilterBuiltins(
  input: unknown,
): NormalizedValue<string | null> {
  if (input === null) return { value: null }
  if (!Array.isArray(input) || input.length > 50) {
    return { error: 'content_filter_builtins must be an array with at most 50 entries or null.' }
  }

  const normalized: Array<{
    action: string
    label: string
    slug: string
  }> = []
  for (const entry of input) {
    if (!isRecord(entry)) return { error: 'content_filter_builtins entries must be objects.' }
    if (typeof entry.slug !== 'string' || !BUILTIN_FILTER_SLUGS.has(entry.slug)) {
      return { error: 'content_filter_builtins[].slug is not supported.' }
    }
    if (typeof entry.action !== 'string' || !BUILTIN_FILTER_ACTIONS.has(entry.action)) {
      return { error: 'content_filter_builtins[].action must be redact, block, or flag.' }
    }
    if (entry.action === 'flag' && entry.slug !== 'regex-prompt-injection') {
      return { error: 'flag is only supported for regex-prompt-injection.' }
    }
    if (PII_FILTER_SLUGS.has(entry.slug) && entry.action === 'flag') {
      return { error: 'PII filters only support block or redact.' }
    }
    if (
      entry.label !== undefined &&
      entry.label !== null &&
      (typeof entry.label !== 'string' || entry.label.length > 100)
    ) {
      return { error: 'content_filter_builtins[].label must be a string up to 100 characters.' }
    }
    normalized.push({
      action: entry.action,
      label: typeof entry.label === 'string' ? entry.label : defaultBuiltinLabel(entry.slug),
      slug: entry.slug,
    })
  }

  return { value: JSON.stringify(normalized) }
}

function defaultBuiltinLabel(slug: string) {
  return `[${slug.toUpperCase().replaceAll('-', '_')}]`
}

function parseJsonStringArray(value: string | null) {
  const parsed = parseJsonArray(value)
  return parsed && parsed.every((item) => typeof item === 'string') ? parsed : null
}

function parseJsonArray(value: string | null) {
  if (!value) return null
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function clampInteger(value: number, min: number, max: number) {
  return Number.isSafeInteger(value) ? Math.min(max, Math.max(min, value)) : min
}
