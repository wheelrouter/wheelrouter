import { randomUUID } from 'node:crypto'
import { eq, or, sql } from 'drizzle-orm'

import { db, schema } from '#/db'
import { API_ERROR_CODES, apiErrorResponse, requireSameOriginMutation } from '#/lib/http-json'
import { readCurrentSession } from '#/lib/session.server'
import {
  resolveSub2ApiSessionUser,
  type Sub2ApiSessionUser,
} from '#/lib/sub2api-user-auth.server'

type LocalUser = { id: string; email: string; name: string }
type LinkRecord = {
  id: string
  localUserId: string
  coreUserId: number
  coreEmailSnapshot: string
  createdAt: Date
  lastVerifiedAt: Date
}

type LinkResult =
  | { status: 'linked' | 'already_linked'; link: LinkRecord }
  | { status: 'local_conflict' | 'core_conflict' }

type LinkStore = {
  findByLocalUserId?: (localUserId: string) => Promise<LinkRecord | null>
  link(input: {
    localUserId: string
    coreUserId: number
    coreEmail: string
  }): Promise<LinkResult>
}

type Dependencies = {
  readLocalSession?: () => Promise<{ user: LocalUser } | null>
  resolveCoreSession?: (
    request: Request,
  ) => Promise<
    | { ok: true; user: Sub2ApiSessionUser }
    | { ok: false; response: Response }
  >
  store?: LinkStore
}

function normalizeEmail(value: string) {
  return value.trim().toLowerCase()
}

async function linkWithDatabase(input: {
  localUserId: string
  coreUserId: number
  coreEmail: string
}): Promise<LinkResult> {
  return db.transaction(async (tx) => {
    const lockKeys = [
      `sub2api-user-link:core:${input.coreUserId}`,
      `sub2api-user-link:local:${input.localUserId}`,
    ].sort()
    for (const key of lockKeys) {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`)
    }

    const rows = await tx
      .select()
      .from(schema.sub2apiUserLink)
      .where(
        or(
          eq(schema.sub2apiUserLink.localUserId, input.localUserId),
          eq(schema.sub2apiUserLink.coreUserId, input.coreUserId),
        ),
      )

    const localLink = rows.find((row) => row.localUserId === input.localUserId)
    if (localLink && localLink.coreUserId !== input.coreUserId) return { status: 'local_conflict' }
    const coreLink = rows.find((row) => row.coreUserId === input.coreUserId)
    if (coreLink && coreLink.localUserId !== input.localUserId) return { status: 'core_conflict' }

    const existing = localLink ?? coreLink
    if (existing) {
      const [link] = await tx
        .update(schema.sub2apiUserLink)
        .set({ coreEmailSnapshot: input.coreEmail, lastVerifiedAt: new Date() })
        .where(eq(schema.sub2apiUserLink.id, existing.id))
        .returning()
      return { status: 'already_linked', link }
    }

    const [link] = await tx
      .insert(schema.sub2apiUserLink)
      .values({
        id: randomUUID(),
        localUserId: input.localUserId,
        coreUserId: input.coreUserId,
        coreEmailSnapshot: input.coreEmail,
      })
      .returning()
    return { status: 'linked', link }
  })
}

const databaseStore: LinkStore = {
  async findByLocalUserId(localUserId) {
    const [link] = await db
      .select()
      .from(schema.sub2apiUserLink)
      .where(eq(schema.sub2apiUserLink.localUserId, localUserId))
      .limit(1)
    return link ?? null
  },
  link: linkWithDatabase,
}

function privateResponse(response: Response) {
  response.headers.set('cache-control', 'private, no-store')
  response.headers.set('vary', 'Cookie')
  return response
}

export async function handleSub2ApiUserLinkRequest(
  request: Request,
  dependencies: Dependencies = {},
) {
  const originError = requireSameOriginMutation(request)
  if (originError) return privateResponse(originError)

  const localSession = await (dependencies.readLocalSession ?? readCurrentSession)()
  if (!localSession) {
    return privateResponse(apiErrorResponse(API_ERROR_CODES.unauthorized, 'Unauthorized', 401))
  }

  const coreSession = await (dependencies.resolveCoreSession ?? resolveSub2ApiSessionUser)(request)
  if (!coreSession.ok) return coreSession.response

  const localEmail = normalizeEmail(localSession.user.email)
  const coreEmail = normalizeEmail(coreSession.user.email)
  if (!localEmail || localEmail !== coreEmail) {
    return Response.json(
      {
        code: 'identity_email_mismatch',
        error: 'The authenticated accounts have different email addresses.',
      },
      { status: 409, headers: { 'cache-control': 'private, no-store', vary: 'Cookie' } },
    )
  }

  const result = await (dependencies.store ?? databaseStore).link({
    localUserId: localSession.user.id,
    coreUserId: coreSession.user.id,
    coreEmail,
  })
  if (!('link' in result)) {
    return Response.json(
      {
        code: 'identity_link_conflict',
        error: 'One of these accounts is already linked to a different identity.',
      },
      { status: 409, headers: { 'cache-control': 'private, no-store', vary: 'Cookie' } },
    )
  }

  return Response.json(
    {
      linked: true,
      alreadyLinked: result.status === 'already_linked',
      coreUser: {
        id: result.link.coreUserId,
        email: result.link.coreEmailSnapshot,
      },
    },
    { headers: { 'cache-control': 'private, no-store', vary: 'Cookie' } },
  )
}

export async function handleSub2ApiUserLinkStatusRequest(
  _request: Request,
  dependencies: Dependencies = {},
) {
  const localSession = await (dependencies.readLocalSession ?? readCurrentSession)()
  if (!localSession) {
    return privateResponse(apiErrorResponse(API_ERROR_CODES.unauthorized, 'Unauthorized', 401))
  }

  const findByLocalUserId = dependencies.store?.findByLocalUserId
    ?? databaseStore.findByLocalUserId!
  const link = await findByLocalUserId(localSession.user.id)
  return Response.json(
    link
      ? {
          linked: true,
          coreUser: { id: link.coreUserId, email: link.coreEmailSnapshot },
          lastVerifiedAt: link.lastVerifiedAt.toISOString(),
        }
      : { linked: false },
    { headers: { 'cache-control': 'private, no-store', vary: 'Cookie' } },
  )
}
