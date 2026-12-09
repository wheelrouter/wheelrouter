import pg from "pg";

import { getDatabaseConnectionString } from "#/db";

const { Client } = pg;
const MANAGED_RECOVERY_LOCK_KEY = "ai-gateway:managed-recovery-scheduler:v1";

type AdvisoryLockClient = {
  connect(): Promise<unknown>;
  query(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: Array<Record<string, unknown>> }>;
  end(): Promise<void>;
};

type LockDependencies = {
  createClient?: (connectionString: string) => AdvisoryLockClient;
  connectionString?: string;
};

export type ManagedRecoveryLockResult<T> =
  | { acquired: false }
  | { acquired: true; value: T };

/**
 * Own a dedicated PostgreSQL session for the complete recovery pass.
 * Session advisory locks are released by PostgreSQL if the process or
 * connection disappears, so a crashed scheduler cannot strand the lock.
 */
export async function withManagedRecoveryLock<T>(
  work: () => Promise<T>,
  dependencies: LockDependencies = {},
): Promise<ManagedRecoveryLockResult<T>> {
  const connectionString =
    dependencies.connectionString ?? getDatabaseConnectionString();
  const client =
    dependencies.createClient?.(connectionString) ??
    (new Client({ connectionString }) as unknown as AdvisoryLockClient);
  let connected = false;
  let acquired = false;

  try {
    await client.connect();
    connected = true;
    const result = await client.query(
      "select pg_try_advisory_lock(hashtextextended($1, 0)) as acquired",
      [MANAGED_RECOVERY_LOCK_KEY],
    );
    if (result.rows.length !== 1 || result.rows[0]?.acquired !== true) {
      return { acquired: false };
    }
    acquired = true;
    return { acquired: true, value: await work() };
  } finally {
    try {
      if (connected && acquired) {
        const result = await client.query(
          "select pg_advisory_unlock(hashtextextended($1, 0)) as released",
          [MANAGED_RECOVERY_LOCK_KEY],
        );
        if (result.rows.length !== 1 || result.rows[0]?.released !== true) {
          throw new Error("managed_recovery_lock_release_failed");
        }
      }
    } finally {
      if (connected) await client.end();
    }
  }
}
