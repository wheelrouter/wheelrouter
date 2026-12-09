import { randomUUID } from 'node:crypto'
import { and, desc, eq, gte, isNotNull, sql } from 'drizzle-orm'

import { db } from '#/db'
import { developerApp, usageEvent } from '#/db/schema'
import {
  parseAppVerificationUrl,
  verifyAppOwnership,
} from '#/lib/app-verification'
import {
  normalizeAppCategories,
  normalizeAppUrl,
} from '#/lib/gateway-core/app-attribution'
import {
  buildDeveloperAppVisibilityUpdate,
  parseDeveloperAppVisibility,
} from '#/lib/developer-app-visibility'
import { readCurrentSession } from '#/lib/session.server'
import { currentUsageLedgerScope } from '#/lib/usage-ledger-scope.server'

const MAX_APP_NAME_LENGTH = 80
const MAX_APP_TITLE_LENGTH = 120
const MAX_APP_DESCRIPTION_LENGTH = 500

export type DeveloperAppInput = {
  appUrl?: unknown
  categories?: unknown
  description?: unknown
  isPublic?: unknown
  name?: unknown
  title?: unknown
}

export type DeveloperAppValidationError = {
  error:
    | 'invalid_app_url'
    | 'invalid_app_visibility'
    | 'missing_app_name'
}

export async function listDeveloperAppsForCurrentUser() {
  const session = await readCurrentSession()

  if (!session) {
    throw new Response('Unauthorized', { status: 401 })
  }

  const rows = await db
    .select()
    .from(developerApp)
    .where(eq(developerApp.userId, session.user.id))
    .orderBy(desc(developerApp.createdAt))

  return rows.map(serializeDeveloperApp)
}

export async function createDeveloperAppForCurrentUser(input: DeveloperAppInput) {
  const session = await readCurrentSession()

  if (!session) {
    throw new Response('Unauthorized', { status: 401 })
  }

  const parsed = parseDeveloperAppInput(input)

  if ('error' in parsed) {
    return parsed
  }

  const [row] = await db
    .insert(developerApp)
    .values({
      id: randomUUID(),
      userId: session.user.id,
      name: parsed.name,
      appUrl: parsed.appUrl,
      appTitle: parsed.title,
      categories: JSON.stringify(parsed.categories),
      description: parsed.description,
      isPublic: parsed.isPublic,
      publicOptInAt: parsed.isPublic ? new Date() : null,
      verificationToken: `agw-app-verify=${randomUUID()}`,
    })
    .onConflictDoUpdate({
      target: [developerApp.userId, developerApp.appUrl],
      set: {
        appTitle: parsed.title,
        categories: JSON.stringify(parsed.categories),
        description: parsed.description,
        name: parsed.name,
        updatedAt: new Date(),
        ...buildDeveloperAppVisibilityUpdate(parsed.visibility),
      },
    })
    .returning()

  return serializeDeveloperApp(row)
}

export async function deleteDeveloperAppForCurrentUser(id: string) {
  const session = await readCurrentSession()

  if (!session) {
    throw new Response('Unauthorized', { status: 401 })
  }

  const [row] = await db
    .delete(developerApp)
    .where(and(eq(developerApp.id, id), eq(developerApp.userId, session.user.id)))
    .returning({ id: developerApp.id })

  return { deleted: Boolean(row), id }
}

export async function updateDeveloperAppVisibilityForCurrentUser(
  id: string,
  input: unknown,
) {
  const session = await readCurrentSession()

  if (!session) {
    throw new Response('Unauthorized', { status: 401 })
  }

  const visibility = parseDeveloperAppVisibility(input)
  if (!visibility.valid || !visibility.provided) {
    return { error: 'invalid_app_visibility' as const }
  }

  const [row] = await db
    .update(developerApp)
    .set({
      ...buildDeveloperAppVisibilityUpdate(visibility),
      updatedAt: new Date(),
    })
    .where(
      and(eq(developerApp.id, id), eq(developerApp.userId, session.user.id)),
    )
    .returning()

  return row
    ? serializeDeveloperApp(row)
    : { error: 'app_not_found' as const }
}

export async function verifyDeveloperAppForCurrentUser(id: string) {
  const session = await readCurrentSession()

  if (!session) {
    throw new Response('Unauthorized', { status: 401 })
  }

  const [app] = await db
    .select()
    .from(developerApp)
    .where(and(eq(developerApp.id, id), eq(developerApp.userId, session.user.id)))
    .limit(1)

  if (!app) {
    return { error: 'app_not_found' as const }
  }

  const verified = await verifyAppOwnership({
    appUrl: app.appUrl,
    token: app.verificationToken,
  })

  const [row] = await db
    .update(developerApp)
    .set({
      verificationStatus: verified ? 'verified' : 'failed',
      updatedAt: new Date(),
    })
    .where(eq(developerApp.id, app.id))
    .returning()

  return serializeDeveloperApp(row)
}

export async function findDeveloperAppForAttribution(input: {
  appUrl: string | null
  userId: string
}) {
  if (!input.appUrl) {
    return null
  }

  const [row] = await db
    .select({
      id: developerApp.id,
      appTitle: developerApp.appTitle,
      name: developerApp.name,
    })
    .from(developerApp)
    .where(
      and(
        eq(developerApp.userId, input.userId),
        eq(developerApp.appUrl, input.appUrl),
      ),
    )
    .limit(1)

  return row ?? null
}

export async function getPublicDeveloperAppProfile(appId: string) {
  const [app] = await db
    .select()
    .from(developerApp)
    .where(
      and(
        eq(developerApp.id, appId),
        eq(developerApp.isPublic, true),
        isNotNull(developerApp.publicOptInAt),
        eq(developerApp.verificationStatus, 'verified'),
      ),
    )
    .limit(1)

  if (!app) {
    return null
  }

  const since = new Date()
  since.setDate(since.getDate() - 30)

  // Public app pages expose only aggregate traffic. Never include user ids,
  // API key ids, prompts, errors, or provider request ids in this surface.
  const [summary] = await db
    .select({
      requests: sql<number>`count(*)::int`,
      totalTokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
      totalCostMicroUsd: sql<number>`coalesce(sum(${usageEvent.costMicroUsd}), 0)::int`,
      unknownCostRequests: sql<number>`count(*) filter (where ${usageEvent.costMicroUsd} is null)::int`,
      avgLatencyMs: sql<number | null>`avg(${usageEvent.latencyMs})::int`,
      lastUsedAt: sql<string | null>`max(${usageEvent.createdAt})::text`,
    })
    .from(usageEvent)
    .where(
      and(
        eq(usageEvent.appId, app.id),
        eq(usageEvent.userId, app.userId),
        currentUsageLedgerScope(),
        gte(usageEvent.createdAt, since),
      ),
    )

  const topModels = await db
    .select({
      model: usageEvent.model,
      provider: usageEvent.provider,
      requests: sql<number>`count(*)::int`,
      totalTokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`,
    })
    .from(usageEvent)
    .where(
      and(
        eq(usageEvent.appId, app.id),
        eq(usageEvent.userId, app.userId),
        currentUsageLedgerScope(),
        gte(usageEvent.createdAt, since),
      ),
    )
    .groupBy(usageEvent.model, usageEvent.provider)
    .orderBy(desc(sql`count(*)`))
    .limit(8)

  return {
    ...serializePublicDeveloperApp(app),
    stats30d: {
      avgLatencyMs: summary?.avgLatencyMs ?? null,
      lastUsedAt: summary?.lastUsedAt ?? null,
      requests: summary?.requests ?? 0,
      totalCostMicroUsd: summary?.totalCostMicroUsd ?? 0,
      unknownCostRequests: summary?.unknownCostRequests ?? 0,
      totalTokens: summary?.totalTokens ?? 0,
    },
    topModels,
  }
}

function parseDeveloperAppInput(
  input: DeveloperAppInput,
): DeveloperAppValidationError | {
  appUrl: string
  categories: Array<string>
  description: string | null
  isPublic: boolean
  name: string
  title: string | null
  visibility: Extract<
    ReturnType<typeof parseDeveloperAppVisibility>,
    { valid: true }
  >
} {
  const name = normalizeText(input.name, MAX_APP_NAME_LENGTH)

  if (!name) {
    return { error: 'missing_app_name' }
  }

  const appUrl = normalizeAppUrl(typeof input.appUrl === 'string' ? input.appUrl : null)

  if (!appUrl || !parseAppVerificationUrl(appUrl)) {
    return { error: 'invalid_app_url' }
  }

  const visibility = parseDeveloperAppVisibility(input.isPublic)
  if (!visibility.valid) {
    return { error: 'invalid_app_visibility' }
  }

  return {
    appUrl,
    categories: normalizeAppCategories(input.categories),
    description: normalizeText(input.description, MAX_APP_DESCRIPTION_LENGTH),
    isPublic: visibility.isPublic,
    name,
    title: normalizeText(input.title, MAX_APP_TITLE_LENGTH),
    visibility,
  }
}

function normalizeText(input: unknown, maxLength: number) {
  const value = typeof input === 'string' ? input.replace(/\s+/g, ' ').trim() : ''

  return value ? value.slice(0, maxLength) : null
}

function serializeDeveloperApp(row: typeof developerApp.$inferSelect) {
  return {
    appTitle: row.appTitle,
    appUrl: row.appUrl,
    categories: parseStoredCategories(row.categories),
    createdAt: row.createdAt.toISOString(),
    description: row.description,
    id: row.id,
    isPublic: row.isPublic,
    name: row.name,
    publicOptInAt: row.publicOptInAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
    verificationStatus: row.verificationStatus,
    verificationToken: row.verificationToken,
  }
}

function serializePublicDeveloperApp(row: typeof developerApp.$inferSelect) {
  return {
    appTitle: row.appTitle,
    appUrl: normalizeAppUrl(row.appUrl) ?? row.appUrl,
    categories: parseStoredCategories(row.categories),
    createdAt: row.createdAt.toISOString(),
    description: row.description,
    id: row.id,
    isPublic: row.isPublic,
    name: row.name,
    updatedAt: row.updatedAt.toISOString(),
    verificationStatus: row.verificationStatus,
  }
}

function parseStoredCategories(input: string | null) {
  if (!input) {
    return []
  }

  try {
    return normalizeAppCategories(JSON.parse(input))
  } catch {
    return normalizeAppCategories(input)
  }
}
