import { chmod, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AuthSmokeError, getAuthCookie } from "../../scripts/smoke/auth.ts";

const sessionValue = "opaque-session-value";
const futureExpiry = Math.floor(Date.now() / 1000) + 3_600;

let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "auth-storage-state-"));
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await rm(directory, { force: true, recursive: true });
});

describe("getAuthCookie storage state", () => {
  it("uses the matching Better Auth cookie without calling sign-in or sign-up", async () => {
    const path = await writeStorageState();
    const fetchMock = vi.fn(
      async (input: string | URL | Request, _init?: RequestInit) => {
        expect(String(input)).toBe(
          "http://localhost:3000/api/auth/get-session",
        );
        return new Response(JSON.stringify({ user: { id: "user_fixture" } }), {
          headers: { "content-type": "application/json" },
          status: 200,
        });
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      getAuthCookie({
        authEmail: "must-not-be-used@example.com",
        authPassword: "must-not-be-used",
        authStorageStatePath: path,
      }),
    ).resolves.toBe(`better-auth.session_token=${sessionValue}`);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]).toEqual({
      headers: { cookie: `better-auth.session_token=${sessionValue}` },
    });
  });

  it.each([
    ["expired", { expires: Math.floor(Date.now() / 1000) - 1 }],
    ["wrong domain", { domain: "example.com" }],
    ["wrong path", { path: "/dashboard" }],
    ["not httpOnly", { httpOnly: false }],
  ])(
    "rejects a %s session cookie before any request",
    async (_label, override) => {
      const path = await writeStorageState(override);
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);

      await expectStorageError(
        path,
        "auth_storage_state_session_cookie_unavailable",
      );
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("rejects invalid JSON with a fixed error and never falls back to account creation", async () => {
    const path = join(directory, "invalid.json");
    await writeFile(path, `not-json-${sessionValue}`, { mode: 0o600 });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const error = await captureStorageError(path);

    expect(error.message).toBe("auth storage state is unavailable");
    expect(error.diagnostics).toEqual({ code: "auth_storage_state_invalid" });
    expect(JSON.stringify(error)).not.toContain(path);
    expect(JSON.stringify(error)).not.toContain(sessionValue);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects symlinks", async () => {
    const target = await writeStorageState();
    const link = join(directory, "linked-state.json");
    await symlink(target, link);
    vi.stubGlobal("fetch", vi.fn());

    const error = await captureStorageError(link);
    expect(error.diagnostics).toEqual({
      code: "auth_storage_state_file_not_regular",
    });
  });

  it.runIf(process.platform !== "win32")(
    "rejects group- or other-readable files",
    async () => {
      const path = await writeStorageState();
      await chmod(path, 0o640);
      vi.stubGlobal("fetch", vi.fn());

      await expectStorageError(
        path,
        "auth_storage_state_file_permissions_invalid",
      );
    },
  );

  it("rejects oversized files before parsing", async () => {
    const path = join(directory, "oversized.json");
    await writeFile(path, "x".repeat(256 * 1024 + 1), { mode: 0o600 });
    vi.stubGlobal("fetch", vi.fn());

    await expectStorageError(path, "auth_storage_state_file_size_invalid");
  });

  it("rejects malformed Playwright-shaped data", async () => {
    const path = join(directory, "malformed.json");
    await writeFile(
      path,
      JSON.stringify({
        cookies: [cookieFixture()],
        origins: {},
        secret: sessionValue,
      }),
      { mode: 0o600 },
    );
    vi.stubGlobal("fetch", vi.fn());

    await expectStorageError(path, "auth_storage_state_invalid");
  });

  it("returns a fixed verification error without exposing cookie material", async () => {
    const path = await writeStorageState();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(`server echoed ${sessionValue}`, { status: 401 }),
      ),
    );

    const error = await captureStorageError(path);
    expect(error.status).toBe(401);
    expect(error.diagnostics).toEqual({
      code: "auth_storage_state_session_verification_failed",
    });
    expect(JSON.stringify(error)).not.toContain(sessionValue);
    expect(error.message).not.toContain(path);
  });

  it("preserves the existing email and password sign-in path", async () => {
    const fetchMock = vi
      .fn<
        (input: string | URL | Request, init?: RequestInit) => Promise<Response>
      >()
      .mockResolvedValueOnce(
        new Response("{}", {
          headers: {
            "set-cookie": `better-auth.session_token=${sessionValue}; Path=/; HttpOnly`,
          },
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ user: { id: "user_fixture" } }), {
          status: 200,
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      getAuthCookie({
        authEmail: "invited@example.com",
        authPassword: "existing-password",
      }),
    ).resolves.toBe(`better-auth.session_token=${sessionValue}`);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
      "/api/auth/sign-in/email",
    );
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain(
      "/api/auth/get-session",
    );
  });
});

async function writeStorageState(override: Record<string, unknown> = {}) {
  const path = join(
    directory,
    `state-${Math.random().toString(36).slice(2)}.json`,
  );
  await writeFile(
    path,
    JSON.stringify({ cookies: [cookieFixture(override)], origins: [] }),
    { mode: 0o600 },
  );
  return path;
}

function cookieFixture(override: Record<string, unknown> = {}) {
  return {
    domain: "localhost",
    expires: futureExpiry,
    httpOnly: true,
    name: "better-auth.session_token",
    path: "/",
    sameSite: "Lax",
    secure: false,
    value: sessionValue,
    ...override,
  };
}

async function expectStorageError(path: string, code: string) {
  const error = await captureStorageError(path);
  expect(error.message).toBe("auth storage state is unavailable");
  expect(error.diagnostics).toEqual({ code });
}

async function captureStorageError(path: string) {
  try {
    await getAuthCookie({
      authEmail: "must-not-be-used@example.com",
      authPassword: "must-not-be-used",
      authStorageStatePath: path,
    });
  } catch (error) {
    expect(error).toBeInstanceOf(AuthSmokeError);
    return error as AuthSmokeError;
  }

  throw new Error("expected getAuthCookie to reject");
}
