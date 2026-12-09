import { randomUUID } from 'node:crypto'

export function assertControlledAccountTarget(input: {
  appBaseUrl: string
  databaseUrl: string
  providerBaseUrl: string
  expectedProviderOrigin: string
  appManaged: string | undefined
}) {
  const app = new URL(input.appBaseUrl)
  const database = new URL(input.databaseUrl)
  const provider = new URL(input.providerBaseUrl)
  const loopback = (host: string) => ['127.0.0.1', '[::1]', 'localhost'].includes(host)
  if (
    input.appManaged !== '1' || app.protocol !== 'http:' || !loopback(app.hostname) ||
    !['postgres:', 'postgresql:'].includes(database.protocol) || !loopback(database.hostname) ||
    provider.protocol !== 'http:' || !loopback(provider.hostname) ||
    provider.origin !== input.expectedProviderOrigin
  ) throw new Error('controlled_account_requires_isolated_loopback_targets')
}

/** Only for the controlled Chat fixture. Does not simulate successful email
 * delivery or relax the actual registration/session verification policy. */
export async function seedControlledVerifiedAccount(input: {
  email: string
  password: string
  target: Parameters<typeof assertControlledAccountTarget>[0]
}) {
  assertControlledAccountTarget(input.target)
  const [{ db }, schema, { hashPassword }] = await Promise.all([
    import('#/db'),
    import('#/db/schema'),
    import('better-auth/crypto'),
  ])
  const id = randomUUID()
  const now = new Date()
  await db.transaction(async tx => {
    await tx.insert(schema.user).values({
      id, email: input.email, name: 'Controlled first-success fixture',
      emailVerified: true, createdAt: now, updatedAt: now,
    })
    await tx.insert(schema.account).values({
      id: randomUUID(), userId: id, accountId: id, providerId: 'credential',
      password: await hashPassword(input.password), createdAt: now, updatedAt: now,
    })
    await tx.insert(schema.creditWallet).values({
      id: randomUUID(), userId: id, balanceMicroUsd: 10_000_000,
    })
    await tx.insert(schema.creditLedger).values({
      id: randomUUID(), userId: id, type: 'grant',
      amountMicroUsd: 10_000_000, balanceAfterMicroUsd: 10_000_000,
    })
  })
  return id
}
