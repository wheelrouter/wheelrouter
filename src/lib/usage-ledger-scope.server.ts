import { and, eq, isNull, type SQL } from 'drizzle-orm';
import { usageEvent } from '#/db/schema';
import { readManagedCoreConfig, type ManagedCoreConfig } from './sub2api-managed-client.server';

type LedgerIdentity = Pick<ManagedCoreConfig, 'instanceId' | 'environment' | 'origin'>;

/** Display queries must not merge independent ledgers. This is additional to,
 * never a substitute for, user/workspace/key authorization. Budget reservations
 * retain their existing conservative enforcement until a separate migration. */
export function buildUsageLedgerScope(config: LedgerIdentity | null): SQL {
  if (!config) return and(
    isNull(usageEvent.nativeInstanceId),
    isNull(usageEvent.nativeEnvironment),
    isNull(usageEvent.nativeOrigin),
  )!;
  return and(
    eq(usageEvent.nativeInstanceId, config.instanceId),
    eq(usageEvent.nativeEnvironment, config.environment),
    eq(usageEvent.nativeOrigin, config.origin),
  )!;
}

export function currentUsageLedgerScope(): SQL {
  // Invalid enabled configuration fails closed; it must not reveal old history.
  return buildUsageLedgerScope(readManagedCoreConfig());
}
