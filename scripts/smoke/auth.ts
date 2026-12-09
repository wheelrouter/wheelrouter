import { constants } from "node:fs";
import { isIP } from "node:net";
import { lstat, open } from "node:fs/promises";
import { isAbsolute } from "node:path";

import { baseUrl } from "./http.ts";

const MAX_STORAGE_STATE_BYTES = 256 * 1024;
const MAX_STORAGE_STATE_PATH_BYTES = 4 * 1024;
const MAX_STORAGE_STATE_COOKIES = 256;
const MAX_STORAGE_STATE_ORIGINS = 128;
const MAX_STORAGE_STATE_LOCAL_STORAGE_ENTRIES = 256;
const SESSION_COOKIE_NAMES = new Set([
  "better-auth.session_token",
  "__Secure-better-auth.session_token",
]);

type AuthRequestResult = {
  cookie: string | null;
  error: string | null;
  setCookieNames: Array<string>;
  status: number;
};

export class AuthSmokeError extends Error {
  readonly diagnostics: Record<string, unknown>;
  readonly status: number;

  constructor(
    message: string,
    status: number,
    diagnostics: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AuthSmokeError";
    this.status = status;
    this.diagnostics = diagnostics;
  }
}

export function isAuthRuntimeUnavailableError(error: unknown) {
  return error instanceof AuthSmokeError && error.status >= 500;
}

export async function getAuthCookie(options: {
  authEmail?: string;
  authPassword?: string;
  authStorageStatePath?: string;
}) {
  if (options.authStorageStatePath !== undefined) {
    const cookie = await readStorageStateSessionCookie(
      options.authStorageStatePath,
      baseUrl,
    );

    try {
      await verifySessionCookie(cookie);
    } catch (error) {
      throw storageStateError(
        "auth_storage_state_session_verification_failed",
        error instanceof AuthSmokeError ? error.status : 500,
      );
    }

    return cookie;
  }

  const email =
    options.authEmail ??
    `smoke-dashboard-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  const password = options.authPassword ?? "!QAZ2wsx-Smoke";

  const signIn = await authRequest("/api/auth/sign-in/email", {
    email,
    password,
  });

  if (signIn.cookie) {
    await verifySessionCookie(signIn.cookie);
    return signIn.cookie;
  }

  const signUp = await authRequest("/api/auth/sign-up/email", {
    email,
    name: "Smoke Dashboard",
    password,
  });

  if (!signUp.cookie) {
    throw new AuthSmokeError(
      `auth smoke could not create a session: sign-in=${signIn.status}, sign-up=${signUp.status}`,
      signUp.status,
      {
        sign_in: summarizeAuthResult(signIn),
        sign_up: summarizeAuthResult(signUp),
      },
    );
  }

  await verifySessionCookie(signUp.cookie);
  return signUp.cookie;
}

async function readStorageStateSessionCookie(
  path: string,
  targetBaseUrl: string,
) {
  if (
    typeof path !== "string" ||
    path.length === 0 ||
    !isAbsolute(path) ||
    Buffer.byteLength(path, "utf8") > MAX_STORAGE_STATE_PATH_BYTES ||
    path.includes("\0")
  ) {
    throw storageStateError("auth_storage_state_path_invalid");
  }

  let handle;

  try {
    const pathStat = await lstat(path);
    if (pathStat.isSymbolicLink() || !pathStat.isFile()) {
      throw storageStateError("auth_storage_state_file_not_regular");
    }

    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    const stat = await handle.stat();

    if (
      !stat.isFile() ||
      stat.dev !== pathStat.dev ||
      stat.ino !== pathStat.ino
    ) {
      throw storageStateError("auth_storage_state_file_not_regular");
    }

    if (typeof process.getuid === "function" && stat.uid !== process.getuid()) {
      throw storageStateError("auth_storage_state_file_owner_invalid");
    }

    if (process.platform !== "win32" && (stat.mode & 0o077) !== 0) {
      throw storageStateError("auth_storage_state_file_permissions_invalid");
    }

    if (stat.size <= 0 || stat.size > MAX_STORAGE_STATE_BYTES) {
      throw storageStateError("auth_storage_state_file_size_invalid");
    }

    const bytes = Buffer.allocUnsafe(MAX_STORAGE_STATE_BYTES + 1);
    let offset = 0;

    while (offset < bytes.length) {
      const result = await handle.read(
        bytes,
        offset,
        bytes.length - offset,
        offset,
      );
      if (result.bytesRead === 0) break;
      offset += result.bytesRead;
    }

    if (offset === 0 || offset > MAX_STORAGE_STATE_BYTES) {
      throw storageStateError("auth_storage_state_file_size_invalid");
    }

    return parseStorageStateSessionCookie(
      bytes.subarray(0, offset).toString("utf8"),
      targetBaseUrl,
    );
  } catch (error) {
    if (error instanceof AuthSmokeError) throw error;
    throw storageStateError("auth_storage_state_file_unavailable");
  } finally {
    await handle?.close().catch(() => undefined);
  }
}

function parseStorageStateSessionCookie(
  serialized: string,
  targetBaseUrl: string,
) {
  let parsed: unknown;
  let target: URL;

  try {
    parsed = JSON.parse(serialized) as unknown;
    target = new URL(`${targetBaseUrl}/api/auth/get-session`);
  } catch {
    throw storageStateError("auth_storage_state_invalid");
  }

  if (
    !hasOnlyDataProperties(parsed, ["cookies", "origins"]) ||
    !Array.isArray(parsed.cookies) ||
    parsed.cookies.length > MAX_STORAGE_STATE_COOKIES ||
    !Array.isArray(parsed.origins) ||
    parsed.origins.length > MAX_STORAGE_STATE_ORIGINS ||
    !validateStorageOrigins(parsed.origins)
  ) {
    throw storageStateError("auth_storage_state_invalid");
  }

  const matchingCookies: Array<string> = [];

  for (const candidate of parsed.cookies) {
    if (
      !hasOnlyDataProperties(candidate, [
        "name",
        "value",
        "domain",
        "path",
        "expires",
        "httpOnly",
        "secure",
        "sameSite",
        "partitionKey",
      ])
    ) {
      throw storageStateError("auth_storage_state_invalid");
    }

    const {
      domain,
      expires,
      httpOnly,
      name,
      partitionKey,
      path,
      sameSite,
      secure,
      value,
    } = candidate;

    if (
      typeof name !== "string" ||
      name.length === 0 ||
      name.length > 128 ||
      typeof value !== "string" ||
      value.length === 0 ||
      value.length > 4096 ||
      !/^[\x21-\x3A\x3C-\x7E]+$/.test(value) ||
      typeof domain !== "string" ||
      domain.length === 0 ||
      domain.length > 253 ||
      typeof path !== "string" ||
      path.length === 0 ||
      path.length > 1024 ||
      !path.startsWith("/") ||
      /[\x00-\x1F\x7F]/.test(path) ||
      typeof expires !== "number" ||
      !Number.isFinite(expires) ||
      typeof httpOnly !== "boolean" ||
      typeof secure !== "boolean" ||
      !["Strict", "Lax", "None"].includes(String(sameSite)) ||
      (partitionKey !== undefined &&
        (typeof partitionKey !== "string" || partitionKey.length > 2048))
    ) {
      throw storageStateError("auth_storage_state_invalid");
    }

    if (!SESSION_COOKIE_NAMES.has(name)) continue;
    if (!httpOnly) continue;
    if (expires !== -1 && expires <= Date.now() / 1000) continue;
    if (!domainMatches(target.hostname, domain)) continue;
    if (!pathMatches(target.pathname, path)) continue;
    if (secure && target.protocol !== "https:") continue;
    if (name.startsWith("__Secure-") && !secure) continue;

    matchingCookies.push(`${name}=${value}`);
  }

  if (matchingCookies.length !== 1) {
    throw storageStateError("auth_storage_state_session_cookie_unavailable");
  }

  return matchingCookies[0];
}

function validateStorageOrigins(origins: Array<unknown>) {
  return origins.every((candidate) => {
    if (!hasOnlyDataProperties(candidate, ["origin", "localStorage"])) {
      return false;
    }

    if (
      typeof candidate.origin !== "string" ||
      candidate.origin.length === 0 ||
      candidate.origin.length > 2048 ||
      !Array.isArray(candidate.localStorage) ||
      candidate.localStorage.length > MAX_STORAGE_STATE_LOCAL_STORAGE_ENTRIES
    ) {
      return false;
    }

    try {
      const origin = new URL(candidate.origin);
      if (origin.origin !== candidate.origin || origin.origin === "null")
        return false;
    } catch {
      return false;
    }

    return candidate.localStorage.every(
      (entry) =>
        hasOnlyDataProperties(entry, ["name", "value"]) &&
        typeof entry.name === "string" &&
        entry.name.length > 0 &&
        entry.name.length <= 1024 &&
        typeof entry.value === "string" &&
        entry.value.length <= 64 * 1024,
    );
  });
}

function hasOnlyDataProperties(
  value: unknown,
  allowedKeys: ReadonlyArray<string>,
): value is Record<string, unknown> {
  if (
    value === null ||
    typeof value !== "object" ||
    Object.getPrototypeOf(value) !== Object.prototype
  ) {
    return false;
  }

  const allowed = new Set(allowedKeys);
  const descriptors = Object.getOwnPropertyDescriptors(value);
  return Object.entries(descriptors).every(
    ([key, descriptor]) =>
      allowed.has(key) && "value" in descriptor && descriptor.enumerable,
  );
}

function domainMatches(hostname: string, cookieDomain: string) {
  const host = hostname.toLowerCase();
  const domain = cookieDomain.toLowerCase().replace(/^\./, "");
  if (!domain || /[\x00-\x20\x7F/:@]/.test(domain)) return false;
  if (host === domain) return true;
  if (isIP(host) !== 0 || isIP(domain) !== 0) return false;
  return host.endsWith(`.${domain}`);
}

function pathMatches(requestPath: string, cookiePath: string) {
  if (requestPath === cookiePath) return true;
  if (!requestPath.startsWith(cookiePath)) return false;
  return cookiePath.endsWith("/") || requestPath[cookiePath.length] === "/";
}

function storageStateError(code: string, status = 400) {
  return new AuthSmokeError("auth storage state is unavailable", status, {
    code,
  });
}

async function authRequest(path: string, body: Record<string, string>) {
  const response = await fetch(`${baseUrl}${path}`, {
    body: JSON.stringify(body),
    headers: {
      "content-type": "application/json",
      origin: baseUrl,
    },
    method: "POST",
  });

  const responseError = response.ok ? null : await readResponseError(response);

  return {
    cookie: readSessionCookie(response.headers),
    error: responseError,
    setCookieNames: readSetCookieNames(response.headers),
    status: response.status,
  };
}

async function verifySessionCookie(cookie: string) {
  const response = await fetch(`${baseUrl}/api/auth/get-session`, {
    headers: { cookie },
  });
  const body = await response.text();
  let hasUser = false;

  try {
    const parsed = JSON.parse(body) as { user?: unknown };
    hasUser = Boolean(parsed.user);
  } catch {
    hasUser = false;
  }

  if (!response.ok || !hasUser) {
    throw new AuthSmokeError(
      `auth smoke session verification failed: status=${response.status}`,
      response.status,
      {
        error: readErrorText(body),
        set_cookie_names: readSetCookieNames(response.headers),
        user_present: hasUser,
      },
    );
  }
}

function readSessionCookie(headers: Headers) {
  const setCookie =
    typeof headers.getSetCookie === "function"
      ? headers.getSetCookie()
      : splitSetCookie(headers.get("set-cookie"));
  const sessionCookie = setCookie.find((cookie) =>
    /^(__Secure-)?better-auth\.session_token=/.test(cookie),
  );

  return sessionCookie?.split(";")[0] ?? null;
}

function readSetCookieNames(headers: Headers) {
  const setCookie =
    typeof headers.getSetCookie === "function"
      ? headers.getSetCookie()
      : splitSetCookie(headers.get("set-cookie"));

  return setCookie
    .map((cookie) => cookie.split("=", 1)[0]?.trim())
    .filter((name): name is string => Boolean(name));
}

async function readResponseError(response: Response) {
  return readErrorText(await response.text());
}

function readErrorText(body: string) {
  if (!body.trim()) return "empty_response_body";

  try {
    const parsed = JSON.parse(body) as Record<string, unknown>;
    for (const key of ["code", "message", "error"]) {
      if (typeof parsed[key] === "string") {
        return `${key}:${String(parsed[key]).slice(0, 240)}`;
      }
    }
  } catch {
    // Fall through to the bounded text form for non-JSON errors.
  }

  return body.replace(/\s+/g, " ").trim().slice(0, 240);
}

function summarizeAuthResult(result: AuthRequestResult) {
  return {
    error: result.error,
    set_cookie_names: result.setCookieNames,
    status: result.status,
  };
}

function splitSetCookie(header: string | null) {
  if (!header) {
    return [];
  }

  return header.split(/,(?=\s*[^;,]+=)/g).map((cookie) => cookie.trim());
}
