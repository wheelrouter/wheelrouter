import { describe, expect, it, vi } from "vitest";

import { withManagedRecoveryLock } from "./managed-recovery-lock.server";

function fakeClient(
  acquire: boolean,
  options: {
    connectError?: Error;
    acquireError?: Error;
    unlockError?: Error;
  } = {},
) {
  const query = vi.fn(async (text: string) => {
    if (text.includes("pg_try_advisory_lock")) {
      if (options.acquireError) throw options.acquireError;
      return { rows: [{ acquired: acquire }] };
    }
    if (options.unlockError) throw options.unlockError;
    return { rows: [{ released: true }] };
  });
  return {
    client: {
      connect: vi.fn(async () => {
        if (options.connectError) throw options.connectError;
      }),
      query,
      end: vi.fn(async () => undefined),
    },
    query,
  };
}

describe("managed recovery distributed lock", () => {
  it("holds one PostgreSQL session around the work and releases it", async () => {
    const events: string[] = [];
    const { client, query } = fakeClient(true);
    query.mockImplementation(async (text: string) => {
      events.push(text.includes("try_") ? "acquire" : "release");
      return text.includes("try_")
        ? { rows: [{ acquired: true }] }
        : { rows: [{ released: true }] };
    });

    const result = await withManagedRecoveryLock(
      async () => {
        events.push("work");
        return "done";
      },
      {
        connectionString: "postgresql://test.invalid/db",
        createClient: () => client,
      },
    );

    expect(result).toEqual({ acquired: true, value: "done" });
    expect(events).toEqual(["acquire", "work", "release"]);
    expect(client.end).toHaveBeenCalledOnce();
  });

  it("does not run work when another instance owns the lock", async () => {
    const { client, query } = fakeClient(false);
    const work = vi.fn();
    await expect(
      withManagedRecoveryLock(work, {
        connectionString: "postgresql://test.invalid/db",
        createClient: () => client,
      }),
    ).resolves.toEqual({ acquired: false });
    expect(work).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledTimes(1);
    expect(client.end).toHaveBeenCalledOnce();
  });

  it("releases the lock and closes the session when work throws", async () => {
    const { client, query } = fakeClient(true);
    await expect(
      withManagedRecoveryLock(
        async () => {
          throw new Error("private recovery detail");
        },
        {
          connectionString: "postgresql://test.invalid/db",
          createClient: () => client,
        },
      ),
    ).rejects.toThrow("private recovery detail");
    expect(query).toHaveBeenCalledTimes(2);
    expect(client.end).toHaveBeenCalledOnce();
  });

  it("fails closed and never starts work when PostgreSQL is unavailable", async () => {
    const { client } = fakeClient(false, {
      connectError: new Error("database host secret"),
    });
    const work = vi.fn();
    await expect(
      withManagedRecoveryLock(work, {
        connectionString: "postgresql://test.invalid/db",
        createClient: () => client,
      }),
    ).rejects.toThrow("database host secret");
    expect(work).not.toHaveBeenCalled();
    expect(client.query).not.toHaveBeenCalled();
  });

  it("closes the session and never starts work when lock acquisition fails", async () => {
    const { client } = fakeClient(false, {
      acquireError: new Error("private advisory lock detail"),
    });
    const work = vi.fn();
    await expect(
      withManagedRecoveryLock(work, {
        connectionString: "postgresql://test.invalid/db",
        createClient: () => client,
      }),
    ).rejects.toThrow("private advisory lock detail");
    expect(work).not.toHaveBeenCalled();
    expect(client.end).toHaveBeenCalledOnce();
  });

  it("closes the session and fails closed when lock release fails", async () => {
    const { client } = fakeClient(true, {
      unlockError: new Error("private database release detail"),
    });
    await expect(
      withManagedRecoveryLock(async () => "done", {
        connectionString: "postgresql://test.invalid/db",
        createClient: () => client,
      }),
    ).rejects.toThrow("private database release detail");
    expect(client.end).toHaveBeenCalledOnce();
  });
});
