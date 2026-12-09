import { drizzle } from "drizzle-orm/node-postgres";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { AsyncLocalStorage } from "node:async_hooks";
import pg from "pg";
import { bindBackgroundTasks } from "#/lib/background-tasks.server";

import * as schema from "./schema";

const { Client, Pool } = pg;

export type Database = NodePgDatabase<typeof schema>;

const requestDatabase = new AsyncLocalStorage<Database>();
const requestDatabaseConnectionString = new AsyncLocalStorage<string>();

const globalForDb = globalThis as unknown as {
  db?: Database;
  pool?: pg.Pool;
};

function getNodeDatabase() {
  if (globalForDb.db) return globalForDb.db;

  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is required outside the Cloudflare request runtime.",
    );
  }

  const pool =
    globalForDb.pool ??
    new Pool({
      connectionString,
    });
  const database = drizzle(pool, { schema });

  globalForDb.db = database;
  globalForDb.pool = pool;

  return database;
}

function getDatabase() {
  return requestDatabase.getStore() ?? getNodeDatabase();
}

export const db = new Proxy({} as Database, {
  get(_target, property) {
    const database = getDatabase();
    const value = Reflect.get(database, property, database);
    return typeof value === "function" ? value.bind(database) : value;
  },
});

export async function runWithRequestDatabase(
  connectionString: string,
  callback: () => Promise<Response>,
) {
  const client = new Client({ connectionString });
  await client.connect();

  const database = drizzle(client, { schema });
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    await client.end();
  };

  try {
    const response = await requestDatabaseConnectionString.run(
      connectionString,
      () => requestDatabase.run(database, callback),
    );

    if (!response.body) {
      await close();
      return response;
    }

    const reader = response.body.getReader();
    const body = new ReadableStream<Uint8Array>({
      pull: bindBackgroundTasks(async (controller) => {
        try {
          const result = await requestDatabaseConnectionString.run(
            connectionString,
            () => requestDatabase.run(database, () => reader.read()),
          );
          if (result.done) {
            controller.close();
            await close();
            return;
          }
          controller.enqueue(result.value);
        } catch (error) {
          controller.error(error);
          await close();
        }
      }),
      cancel: bindBackgroundTasks(async (reason) => {
        try {
          await requestDatabaseConnectionString.run(connectionString, () =>
            requestDatabase.run(database, () => reader.cancel(reason)),
          );
        } finally {
          await close();
        }
      }),
    });

    return new Response(body, {
      headers: response.headers,
      status: response.status,
      statusText: response.statusText,
    });
  } catch (error) {
    await close();
    throw error;
  }
}

/** Connection authority for work that must own a dedicated PostgreSQL
 * session, such as a session-level advisory lock. */
export function getDatabaseConnectionString() {
  const connectionString =
    requestDatabaseConnectionString.getStore() ??
    process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is required for a dedicated database session.",
    );
  }
  return connectionString;
}

export { schema };
