import { createHash, randomBytes, randomUUID } from 'node:crypto'

import { eq, sql } from 'drizzle-orm'

import { db } from '#/db'
import { apiKey, creditLedger, creditWallet, user } from '#/db/schema'

const email = requiredEnv('ALPHA_USER_EMAIL').toLowerCase()
const keyName = process.env.ALPHA_API_KEY_NAME ?? 'Private alpha key'
const plaintextKey = process.env.ALPHA_API_KEY ?? createPlaintextApiKey()
const allowedModels = normalizeAllowedModels(process.env.ALPHA_ALLOWED_MODELS)
const grantMicroUsd = readPositiveInt(process.env.ALPHA_GRANT_MICRO_USD, 0)

async function main() {
  const [existingUser] = await db
    .select({
      email: user.email,
      id: user.id,
    })
    .from(user)
    .where(eq(user.email, email))
    .limit(1)

  if (!existingUser) {
    throw new Error(`No user found for ${email}. Sign up in the hosted app first.`)
  }

  const now = new Date()
  const [created] = await db
    .insert(apiKey)
    .values({
      allowedModels,
      createdAt: now,
      id: randomUUID(),
      keyHash: hashApiKey(plaintextKey),
      keyLast4: plaintextKey.slice(-4),
      keyPrefix: plaintextKey.slice(0, 12),
      name: keyName,
      userId: existingUser.id,
    })
    .returning({
      id: apiKey.id,
      keyLast4: apiKey.keyLast4,
      keyPrefix: apiKey.keyPrefix,
      name: apiKey.name,
    })

  if (!created) {
    throw new Error('Unable to create alpha API key.')
  }

  if (grantMicroUsd > 0) {
    await grantAlphaCredits({
      amountMicroUsd: grantMicroUsd,
      description: 'Private alpha credit grant',
      externalId: `private-alpha:${created.id}`,
      userId: existingUser.id,
    })
  }

  console.log('Private alpha API key created.')
  console.log(`User: ${existingUser.email}`)
  console.log(`Name: ${created.name}`)
  console.log(`Prefix: ${created.keyPrefix}`)
  console.log(`Last4: ${created.keyLast4}`)
  console.log(`Allowed models: ${allowedModels ?? 'all'}`)
  console.log(`Credits granted: ${grantMicroUsd}`)
  console.log(`API key: ${plaintextKey}`)
}

function createPlaintextApiKey() {
  return `sk-agw_${randomBytes(32).toString('base64url')}`
}

function hashApiKey(key: string) {
  return createHash('sha256').update(key).digest('hex')
}

function normalizeAllowedModels(input: string | undefined) {
  if (!input) {
    return null
  }

  const models = Array.from(
    new Set(
      input
        .split(',')
        .map((model) => model.trim())
        .filter(Boolean),
    ),
  )

  return models.length > 0 ? models.join(',') : null
}

function readPositiveInt(input: string | undefined, fallback: number) {
  if (!input) {
    return fallback
  }

  const value = Number.parseInt(input, 10)
  return Number.isFinite(value) && value > 0 ? value : fallback
}

async function grantAlphaCredits(input: {
  amountMicroUsd: number
  description: string
  externalId: string
  userId: string
}) {
  const [wallet] = await db
    .insert(creditWallet)
    .values({
      balanceMicroUsd: input.amountMicroUsd,
      id: randomUUID(),
      userId: input.userId,
    })
    .onConflictDoUpdate({
      set: {
        balanceMicroUsd: sql`${creditWallet.balanceMicroUsd} + ${input.amountMicroUsd}`,
        updatedAt: new Date(),
      },
      target: creditWallet.userId,
    })
    .returning({
      balanceMicroUsd: creditWallet.balanceMicroUsd,
    })

  await db.insert(creditLedger).values({
    amountMicroUsd: input.amountMicroUsd,
    balanceAfterMicroUsd: wallet?.balanceMicroUsd ?? input.amountMicroUsd,
    description: input.description,
    externalId: input.externalId,
    id: randomUUID(),
    type: 'grant',
    userId: input.userId,
  })
}

function requiredEnv(name: string) {
  const value = process.env[name]
  if (!value) {
    throw new Error(`${name} is required.`)
  }

  return value
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
