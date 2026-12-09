import { createHash, randomUUID } from 'node:crypto'

import { eq } from 'drizzle-orm'

import { db } from '#/db'
import {
  apiKey,
  creditLedger,
  creditWallet,
  usageEvent,
  user,
} from '#/db/schema'

const demoUserId = 'local-demo-user'
const demoApiKey = process.env.LOCAL_DEMO_API_KEY ?? 'sk-agw_local_demo'

async function main() {
  const now = new Date()
  await db
    .insert(user)
    .values({
      id: demoUserId,
      name: 'Local Demo',
      email: 'demo@ai-gateway.local',
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()

  await db
    .insert(apiKey)
    .values({
      id: 'local-demo-api-key',
      name: 'Local demo key',
      keyHash: hashApiKey(demoApiKey),
      keyPrefix: demoApiKey.slice(0, 12),
      keyLast4: demoApiKey.slice(-4),
      allowedModels: null,
      userId: demoUserId,
      createdAt: now,
    })
    .onConflictDoNothing()

  await db
    .insert(creditWallet)
    .values({
      id: 'local-demo-wallet',
      userId: demoUserId,
      balanceMicroUsd: 10_000_000,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()

  const existingLedger = await db
    .select({ id: creditLedger.id })
    .from(creditLedger)
    .where(eq(creditLedger.externalId, 'local-seed-grant'))
    .limit(1)

  if (existingLedger.length === 0) {
    await db.insert(creditLedger).values({
      id: randomUUID(),
      userId: demoUserId,
      type: 'grant',
      externalId: 'local-seed-grant',
      amountMicroUsd: 10_000_000,
      balanceAfterMicroUsd: 10_000_000,
      description: 'Local seed credits',
      createdAt: now,
    })
  }

  await seedUsageEvents(now)

  console.log('Local seed complete.')
  console.log(`Demo API key: ${demoApiKey}`)
}

async function seedUsageEvents(now: Date) {
  const existingRows = await db
    .select({ id: usageEvent.id })
    .from(usageEvent)
    .where(eq(usageEvent.userId, demoUserId))
    .limit(1)

  if (existingRows.length > 0) {
    return
  }

  const rows = [
    {
      model: 'openai/gpt-4.1-mini',
      provider: 'openai',
      statusCode: '200',
      promptTokens: 120,
      completionTokens: 36,
      totalTokens: 156,
      costMicroUsd: 106,
      latencyMs: 820,
      createdAt: minutesAgo(now, 14),
    },
    {
      model: 'openai/gpt-4o-mini',
      provider: 'openai',
      statusCode: '200',
      promptTokens: 80,
      completionTokens: 22,
      totalTokens: 102,
      costMicroUsd: 25,
      latencyMs: 640,
      createdAt: minutesAgo(now, 62),
    },
    {
      model: 'anthropic/claude-sonnet-4',
      provider: 'anthropic',
      statusCode: '502',
      promptTokens: 90,
      completionTokens: 0,
      totalTokens: 90,
      costMicroUsd: 0,
      latencyMs: 2400,
      errorMessage: 'Local seeded upstream error',
      createdAt: minutesAgo(now, 130),
    },
  ]

  await db.insert(usageEvent).values(
    rows.map((row) => ({
      id: randomUUID(),
      userId: demoUserId,
      apiKeyId: 'local-demo-api-key',
      apiKeyName: 'Local demo key',
      providerRequestId: `seed_${randomUUID()}`,
      ...row,
    })),
  )
}

function hashApiKey(key: string) {
  return createHash('sha256').update(key).digest('hex')
}

function minutesAgo(now: Date, minutes: number) {
  return new Date(now.getTime() - minutes * 60_000)
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
