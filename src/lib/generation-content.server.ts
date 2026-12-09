import { and, eq, or, sql } from 'drizzle-orm'

import { safeDatabaseError } from '#/lib/safe-database-error'
import { db } from '#/db'
import { apiKey, generationContent, usageEvent, workspace } from '#/db/schema'
import { readGenerationContentRetentionConfig } from './generation-content-retention-config'
import { createGenerationContentSnapshot } from './generation-content-snapshot'
import {
  parseStoredGenerationContent,
  type GenerationContentJsonValue,
} from './generation-content-storage'
import { currentUsageLedgerScope } from './usage-ledger-scope.server'

type GenerationContentInput = {
  apiKeyId: string
  generationId: string
  input: unknown
  output: unknown
  userId: string
  workspaceId: string | null
}

type GenerationContentRow = {
  createdAt: Date
  expiresAt: Date | null
  generationId: string
  inputJson: string
  outputJson: string
}

export function isGenerationContentRetentionEnabled() {
  return readGenerationContentRetentionConfig(process.env).enabled
}

export async function saveGenerationContentIfEnabled(input: GenerationContentInput) {
  if (!isGenerationContentRetentionEnabled()) {
    return { saved: false as const, reason: 'disabled' as const }
  }

  const policy = await readWorkspaceRetentionPolicy(input)
  if (!policy.allowed) {
    return { saved: false as const, reason: policy.reason }
  }

  const serialized = prepareGenerationContentForStorage(input)
  if (!serialized.ok) {
    return { saved: false as const, reason: 'snapshot_rejected' as const }
  }

  const expiresAt = readRetentionExpiry()

  try {
    await db
      .insert(generationContent)
      .values({
        apiKeyId: input.apiKeyId,
        expiresAt,
        generationId: input.generationId,
        inputJson: serialized.inputJson,
        outputJson: serialized.outputJson,
        userId: input.userId,
      })
      .onConflictDoUpdate({
        set: {
          expiresAt,
          inputJson: serialized.inputJson,
          outputJson: serialized.outputJson,
        },
        target: generationContent.generationId,
      })

    return { saved: true as const }
  } catch (error) {
    // Content retention is an observability feature, not the critical request
    // path. A storage failure must not turn a successful model call into a 500.
    console.warn('Failed to save generation content.', safeDatabaseError(error))
    return { saved: false as const, reason: 'storage_failed' as const }
  }
}

export function prepareGenerationContentForStorage(
  input: Pick<GenerationContentInput, 'input' | 'output'>,
) {
  const inputSnapshot = createGenerationContentSnapshot(input.input)
  if (!inputSnapshot.ok) return { ok: false as const }

  const outputSnapshot = createGenerationContentSnapshot(input.output)
  if (!outputSnapshot.ok) return { ok: false as const }

  return {
    inputJson: JSON.stringify(inputSnapshot.value),
    ok: true as const,
    outputJson: JSON.stringify(outputSnapshot.value),
  }
}

async function readWorkspaceRetentionPolicy(
  input: Pick<GenerationContentInput, 'apiKeyId' | 'generationId' | 'userId' | 'workspaceId'>,
): Promise<
  | { allowed: true }
  | {
      allowed: false
      reason:
        | 'api_key_filtered'
        | 'sampling_excluded'
        | 'workspace_disabled'
        | 'workspace_policy_unavailable'
    }
> {
  if (!input.workspaceId) {
    return { allowed: false, reason: 'workspace_disabled' }
  }

  try {
    const [row] = await db
      .select({
        apiKeyIds: workspace.ioLoggingApiKeyIds,
        enabled: workspace.isObservabilityIoLoggingEnabled,
        samplingRatePpm: workspace.ioLoggingSamplingRatePpm,
      })
      .from(workspace)
      .where(
        and(
          eq(workspace.id, input.workspaceId),
          eq(workspace.userId, input.userId),
        ),
      )
      .limit(1)

    if (!row?.enabled) {
      return { allowed: false, reason: 'workspace_disabled' }
    }

    if (
      !Number.isSafeInteger(row.samplingRatePpm) ||
      row.samplingRatePpm < 1 ||
      row.samplingRatePpm > 1_000_000
    ) {
      return { allowed: false, reason: 'workspace_policy_unavailable' }
    }

    const apiKeyIds = parseApiKeyIds(row.apiKeyIds)
    if (apiKeyIds) {
      const [key] = await db
        .select({ openRouterId: apiKey.openRouterId })
        .from(apiKey)
        .where(
          and(
            eq(apiKey.id, input.apiKeyId),
            eq(apiKey.userId, input.userId),
            eq(apiKey.workspaceId, input.workspaceId),
          ),
        )
        .limit(1)

      if (!key || !apiKeyIds.includes(String(key.openRouterId))) {
        return { allowed: false, reason: 'api_key_filtered' }
      }
    }

    if (sampleHash(input.generationId) >= row.samplingRatePpm) {
      return { allowed: false, reason: 'sampling_excluded' }
    }

    return { allowed: true }
  } catch (error) {
    console.warn('Failed to read workspace content-retention policy.')
    void error
    return { allowed: false, reason: 'workspace_policy_unavailable' }
  }
}

function parseApiKeyIds(value: string | null): Array<string> | null {
  if (!value) return null
  try {
    const parsed = JSON.parse(value) as unknown
    return Array.isArray(parsed) &&
      parsed.every(
        (item) =>
          (typeof item === 'string' && item.length > 0) ||
          Number.isSafeInteger(item),
      )
      ? parsed.map(String)
      : []
  } catch {
    return []
  }
}

function sampleHash(value: string) {
  let hash = 0
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) % 1_000_000
  }
  return hash
}

export async function getGenerationContentForUser(input: {
  generationId: string
  userId: string
}) {
  const [row] = await db
    .select({
      createdAt: generationContent.createdAt,
      expiresAt: generationContent.expiresAt,
      generationId: generationContent.generationId,
      inputJson: generationContent.inputJson,
      outputJson: generationContent.outputJson,
    })
    .from(generationContent)
    .innerJoin(usageEvent, and(
      eq(usageEvent.id, generationContent.generationId),
      eq(usageEvent.userId, generationContent.userId),
    ))
    .where(
      and(
        eq(generationContent.generationId, input.generationId),
        eq(generationContent.userId, input.userId),
        currentUsageLedgerScope(),
        or(
          sql`${generationContent.expiresAt} is null`,
          sql`${generationContent.expiresAt} > now()`,
        ),
      ),
    )
    .limit(1)

  return row ? formatGenerationContent(row) : null
}

export function buildGenerationContentSnapshot(input: {
  requestBody: Record<string, unknown>
  responseBody: Record<string, unknown>
}) {
  return {
    input: {
      messages: normalizeJsonValue(input.requestBody.messages, []),
      model: normalizeJsonValue(input.requestBody.model, null),
    },
    output: readGenerationOutput(input.responseBody),
  }
}

function readGenerationOutput(responseBody: Record<string, unknown>) {
  const choices = Array.isArray(responseBody.choices) ? responseBody.choices : []
  const firstChoice = choices[0]
  const message =
    firstChoice &&
    typeof firstChoice === 'object' &&
    !Array.isArray(firstChoice) &&
    'message' in firstChoice &&
    firstChoice.message &&
    typeof firstChoice.message === 'object' &&
    !Array.isArray(firstChoice.message)
      ? (firstChoice.message as Record<string, unknown>)
      : null

  return {
    completion: normalizeAssistantContent(message?.content),
    reasoning: normalizeJsonValue(message?.reasoning, null),
  }
}

function normalizeAssistantContent(content: unknown) {
  if (typeof content === 'string') {
    return content
  }

  if (Array.isArray(content)) {
    return content
      .map((part) =>
        part &&
        typeof part === 'object' &&
        !Array.isArray(part) &&
        'text' in part &&
        typeof part.text === 'string'
          ? part.text
          : '',
      )
      .filter(Boolean)
      .join('\n')
  }

  return null
}

function formatGenerationContent(row: GenerationContentRow) {
  return {
    data: {
      input: readStoredGenerationContentInput(row.inputJson),
      output: readStoredGenerationContentObject(row.outputJson),
    },
    generation_id: row.generationId,
    created_at: row.createdAt.toISOString(),
    expires_at: row.expiresAt?.toISOString() ?? null,
  }
}

function readStoredGenerationContentInput(value: string) {
  const parsed = readStoredGenerationContentObject(value)
  if (!parsed) return null

  const messages = Array.isArray(parsed.messages)
    ? parsed.messages.filter(isGenerationContentRecord)
    : []
  return { ...parsed, messages }
}

function readStoredGenerationContentObject(value: string) {
  const parsed = parseStoredGenerationContent(value, null)
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? parsed
    : null
}

function isGenerationContentRecord(
  value: GenerationContentJsonValue,
): value is { [key: string]: GenerationContentJsonValue } {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function normalizeJsonValue(value: unknown, fallback: unknown) {
  const snapshot = createGenerationContentSnapshot(value ?? fallback)
  return snapshot.ok ? snapshot.value : fallback
}

function readRetentionExpiry() {
  const { retentionDays } = readGenerationContentRetentionConfig(process.env)
  const expiresAt = new Date()
  expiresAt.setDate(expiresAt.getDate() + retentionDays)
  return expiresAt
}
