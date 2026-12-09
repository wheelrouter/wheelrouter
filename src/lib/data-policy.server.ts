import { randomUUID } from 'node:crypto'

import { eq } from 'drizzle-orm'

import { db } from '#/db'
import { userDataPolicy } from '#/db/schema'
import { readCurrentSession } from '#/lib/session.server'

// Account-level data privacy policy. One row per user; the dashboard Privacy
// toggles read/write these. Camel-cased booleans here are the wire shape; the
// DB columns are snake_case (see schema.ts). NOTE: this currently persists the
// user's stated preference for parity with OpenRouter's settings surface;
// gateway-side ZDR/data-policy enforcement is a separate routing-policy slice.

export type DataPolicy = {
  zdrNonFrontier: boolean
  zdrAnthropic: boolean
  zdrOpenAI: boolean
  zdrGoogle: boolean
  paidTrain: boolean
  freeTrain: boolean
  freePublish: boolean
  discount: boolean
  allowedProviders: Array<string>
  ignoredProviders: Array<string>
  promptInjectionAllowlist: Array<string>
}

function parseProviderList(value: string): Array<string> {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

function serializeProviderList(value: Array<string>): string {
  return [...new Set(value.map((item) => item.trim()).filter(Boolean))].join(',')
}

// Allowlist phrases are newline-separated (phrases may contain commas).
function parseLineList(value: string): Array<string> {
  return value
    .split('\n')
    .map((item) => item.trim())
    .filter(Boolean)
}

function serializeLineList(value: Array<string>): string {
  return [...new Set(value.map((item) => item.trim()).filter(Boolean))].join('\n')
}

type DataPolicyRow = typeof userDataPolicy.$inferSelect

function toDataPolicy(row: DataPolicyRow): DataPolicy {
  return {
    zdrNonFrontier: row.zdrNonFrontier,
    zdrAnthropic: row.zdrAnthropic,
    zdrOpenAI: row.zdrOpenai,
    zdrGoogle: row.zdrGoogle,
    paidTrain: row.paidTrain,
    freeTrain: row.freeTrain,
    freePublish: row.freePublish,
    discount: row.dataDiscount,
    allowedProviders: parseProviderList(row.allowedProviders),
    ignoredProviders: parseProviderList(row.ignoredProviders),
    promptInjectionAllowlist: parseLineList(row.promptInjectionAllowlist),
  }
}

async function ensureRowForUser(userId: string): Promise<DataPolicyRow> {
  const [existing] = await db
    .select()
    .from(userDataPolicy)
    .where(eq(userDataPolicy.userId, userId))
    .limit(1)

  if (existing) {
    return existing
  }

  const now = new Date()
  const [created] = await db
    .insert(userDataPolicy)
    .values({ id: randomUUID(), userId, createdAt: now, updatedAt: now })
    .onConflictDoNothing({ target: userDataPolicy.userId })
    .returning()

  if (created) {
    return created
  }

  const [row] = await db
    .select()
    .from(userDataPolicy)
    .where(eq(userDataPolicy.userId, userId))
    .limit(1)

  if (!row) {
    throw new Response('Unable to initialize data policy', { status: 500 })
  }

  return row
}

export async function getDataPolicyForUserId(userId: string): Promise<DataPolicy> {
  return toDataPolicy(await ensureRowForUser(userId))
}

export async function getDataPolicyForCurrentUser(): Promise<DataPolicy> {
  const session = await readCurrentSession()

  if (!session) {
    throw new Response('Unauthorized', { status: 401 })
  }

  return getDataPolicyForUserId(session.user.id)
}

export async function updateDataPolicyForCurrentUser(
  patch: Partial<DataPolicy>,
): Promise<DataPolicy> {
  const session = await readCurrentSession()

  if (!session) {
    throw new Response('Unauthorized', { status: 401 })
  }

  await ensureRowForUser(session.user.id)

  const set: Partial<typeof userDataPolicy.$inferInsert> = {}
  if (patch.zdrNonFrontier !== undefined) set.zdrNonFrontier = patch.zdrNonFrontier
  if (patch.zdrAnthropic !== undefined) set.zdrAnthropic = patch.zdrAnthropic
  if (patch.zdrOpenAI !== undefined) set.zdrOpenai = patch.zdrOpenAI
  if (patch.zdrGoogle !== undefined) set.zdrGoogle = patch.zdrGoogle
  if (patch.paidTrain !== undefined) set.paidTrain = patch.paidTrain
  if (patch.freeTrain !== undefined) set.freeTrain = patch.freeTrain
  if (patch.freePublish !== undefined) set.freePublish = patch.freePublish
  if (patch.discount !== undefined) set.dataDiscount = patch.discount
  if (patch.allowedProviders !== undefined)
    set.allowedProviders = serializeProviderList(patch.allowedProviders)
  if (patch.ignoredProviders !== undefined)
    set.ignoredProviders = serializeProviderList(patch.ignoredProviders)
  if (patch.promptInjectionAllowlist !== undefined)
    set.promptInjectionAllowlist = serializeLineList(patch.promptInjectionAllowlist)

  if (Object.keys(set).length > 0) {
    set.updatedAt = new Date()
    await db
      .update(userDataPolicy)
      .set(set)
      .where(eq(userDataPolicy.userId, session.user.id))
  }

  const [row] = await db
    .select()
    .from(userDataPolicy)
    .where(eq(userDataPolicy.userId, session.user.id))
    .limit(1)

  return toDataPolicy(row!)
}
