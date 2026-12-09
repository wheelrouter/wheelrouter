import pg from 'pg'

import { getDatabaseConnectionString } from '#/db'

const { Client } = pg
const CHAT_ROOM_RETENTION_LOCK_KEY =
  'ai-gateway:chat-room-retention-scheduler:v1'

type AdvisoryLockClient = {
  connect(): Promise<unknown>
  query(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: Array<Record<string, unknown>> }>
  end(): Promise<void>
}

type ChatRoomRetentionLockDependencies = {
  connectionString?: string
  createClient?: (connectionString: string) => AdvisoryLockClient
}

export type ChatRoomRetentionLockResult<T> =
  | { acquired: false }
  | { acquired: true; value: T }

/** Owns a dedicated PostgreSQL session for the complete retention pass. */
export async function withChatRoomRetentionLock<T>(
  work: () => Promise<T>,
  dependencies: ChatRoomRetentionLockDependencies = {},
): Promise<ChatRoomRetentionLockResult<T>> {
  const connectionString =
    dependencies.connectionString ?? getDatabaseConnectionString()
  const client =
    dependencies.createClient?.(connectionString) ??
    (new Client({ connectionString }) as unknown as AdvisoryLockClient)
  let connected = false
  let acquired = false

  try {
    await client.connect()
    connected = true
    const result = await client.query(
      'select pg_try_advisory_lock(hashtextextended($1, 0)) as acquired',
      [CHAT_ROOM_RETENTION_LOCK_KEY],
    )
    if (result.rows.length !== 1 || result.rows[0]?.acquired !== true) {
      return { acquired: false }
    }
    acquired = true
    return { acquired: true, value: await work() }
  } finally {
    try {
      if (connected && acquired) {
        const result = await client.query(
          'select pg_advisory_unlock(hashtextextended($1, 0)) as released',
          [CHAT_ROOM_RETENTION_LOCK_KEY],
        )
        if (result.rows.length !== 1 || result.rows[0]?.released !== true) {
          throw new Error('chat_room_retention_lock_release_failed')
        }
      }
    } finally {
      if (connected) await client.end()
    }
  }
}
