import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

import {
  API_ERROR_CODES,
  apiErrorResponse,
  readJsonObjectBody,
  requireSameOriginMutation,
} from "#/lib/http-json";

type Environment = Readonly<Record<string, string | undefined>>;
type Fetch = typeof fetch;

type Dependencies = {
  env?: Environment;
  fetch?: Fetch;
  timeoutMs?: number;
};

type CoreEnvelope<T> = {
  code: number;
  message: string;
  data?: T;
};

export type Sub2ApiUserApiSession = {
  user: Sub2ApiSessionUser;
  request<T>(
    path: string,
    init?: RequestInit,
  ): Promise<{ ok: true; data: T } | { ok: false; response: Response }>;
};

type CoreAuthTokens = {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
};

export type Sub2ApiSessionUser = {
  id: number;
  email: string;
  username: string;
  role: "admin" | "user";
  balance: number;
  concurrency: number;
  status: "active" | "disabled";
  allowedGroups: number[] | null;
  runMode?: "standard" | "simple";
};

const SESSION_COOKIE = "agw_core_session";
const SESSION_COOKIE_HTTPS = `__Host-${SESSION_COOKIE}`;
const TWO_FACTOR_COOKIE = "agw_core_2fa";
const TWO_FACTOR_COOKIE_HTTPS = `__Host-${TWO_FACTOR_COOKIE}`;
const REFRESH_MAX_AGE = 60 * 60 * 24 * 30;
const TWO_FACTOR_MAX_AGE = 60 * 5;
const CORE_TIMEOUT_MS = 10_000;

type CoreSession = {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: number;
};

function authError(code: string, error: string, status: number) {
  return Response.json(
    { code, error },
    {
      status,
      headers: { "cache-control": "private, no-store", vary: "Cookie" },
    },
  );
}

function privateResponse(response: Response) {
  response.headers.set("cache-control", "private, no-store");
  response.headers.set("vary", "Cookie");
  return response;
}

function resolveCoreBaseUrl(env: Environment) {
  const raw =
    env.SUB2API_USER_API_BASE_URL?.trim() || "http://127.0.0.1:8088/api/v1";
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }

  const loopback =
    url.hostname === "localhost" ||
    url.hostname === "[::1]" ||
    /^127(?:\.\d{1,3}){3}$/.test(url.hostname);

  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !["/api/v1", "/api/v1/"].includes(url.pathname) ||
    !(url.protocol === "https:" || (url.protocol === "http:" && loopback))
  ) {
    return null;
  }

  return `${url.origin}/api/v1`;
}

function cookieNames(request: Request) {
  const secure = new URL(request.url).protocol === "https:";
  return {
    session: secure ? SESSION_COOKIE_HTTPS : SESSION_COOKIE,
    twoFactor: secure ? TWO_FACTOR_COOKIE_HTTPS : TWO_FACTOR_COOKIE,
    secure,
  };
}

function sessionEncryptionKey(env: Environment) {
  const dedicatedSecret = env.SUB2API_SESSION_SECRET?.trim();
  const developmentFallback =
    env.NODE_ENV === "production" ? undefined : env.BETTER_AUTH_SECRET?.trim();
  const secret = dedicatedSecret || developmentFallback;
  if (!secret || secret.length < 32) return null;
  return createHash("sha256").update(`sub2api-session:v1\0${secret}`).digest();
}

function encodeSession(session: CoreSession, env: Environment) {
  const key = sessionEncryptionKey(env);
  if (!key) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(session), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

function decodeSession(value: string, env: Environment): CoreSession | null {
  const key = sessionEncryptionKey(env);
  if (!key) return null;
  const [ivValue, tagValue, encryptedValue, ...rest] = value.split(".");
  if (!ivValue || !tagValue || !encryptedValue || rest.length) return null;
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(ivValue, "base64url"),
    );
    decipher.setAuthTag(Buffer.from(tagValue, "base64url"));
    const decoded = JSON.parse(
      Buffer.concat([
        decipher.update(Buffer.from(encryptedValue, "base64url")),
        decipher.final(),
      ]).toString("utf8"),
    ) as Partial<CoreSession>;
    if (
      typeof decoded.accessToken !== "string" ||
      !decoded.accessToken ||
      typeof decoded.refreshToken !== "string" ||
      !decoded.refreshToken ||
      typeof decoded.accessExpiresAt !== "number" ||
      !Number.isFinite(decoded.accessExpiresAt)
    ) {
      return null;
    }
    return decoded as CoreSession;
  } catch {
    return null;
  }
}

function encodeTwoFactorChallenge(tempToken: string, env: Environment) {
  return encodeSession(
    {
      accessToken: tempToken,
      refreshToken: "2fa",
      accessExpiresAt: Date.now() + TWO_FACTOR_MAX_AGE * 1000,
    },
    env,
  );
}

function decodeTwoFactorChallenge(value: string, env: Environment) {
  const decoded = decodeSession(value, env);
  if (
    !decoded ||
    decoded.refreshToken !== "2fa" ||
    decoded.accessExpiresAt <= Date.now()
  )
    return null;
  return decoded.accessToken;
}

function readCookie(request: Request, name: string) {
  const header = request.headers.get("cookie");
  if (!header) return null;

  for (const part of header.split(/;\s*/)) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator) !== name) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1));
    } catch {
      return null;
    }
  }
  return null;
}

function serializeCookie(
  name: string,
  value: string,
  options: { maxAge: number; secure: boolean },
) {
  return [
    `${name}=${encodeURIComponent(value)}`,
    "HttpOnly",
    options.secure ? "Secure" : null,
    "SameSite=Lax",
    "Path=/",
    `Max-Age=${options.maxAge}`,
  ]
    .filter(Boolean)
    .join("; ");
}

function appendSessionCookie(
  response: Response,
  request: Request,
  tokens: Required<
    Pick<CoreAuthTokens, "access_token" | "refresh_token" | "expires_in">
  >,
  env: Environment,
) {
  const names = cookieNames(request);
  const value = encodeSession(
    {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      accessExpiresAt: Date.now() + tokens.expires_in * 1000,
    },
    env,
  );
  if (!value || value.length > 3800) return false;
  response.headers.append(
    "set-cookie",
    serializeCookie(names.session, value, {
      maxAge: REFRESH_MAX_AGE,
      secure: names.secure,
    }),
  );
  return true;
}

function clearSessionCookies(response: Response, request: Request) {
  const names = cookieNames(request);
  response.headers.append(
    "set-cookie",
    serializeCookie(names.session, "", { maxAge: 0, secure: names.secure }),
  );
}

function appendTwoFactorCookie(
  response: Response,
  request: Request,
  tempToken: string,
  env: Environment,
) {
  const names = cookieNames(request);
  const value = encodeTwoFactorChallenge(tempToken, env);
  if (!value || value.length > 3800) return false;
  response.headers.append(
    "set-cookie",
    serializeCookie(names.twoFactor, value, {
      maxAge: TWO_FACTOR_MAX_AGE,
      secure: names.secure,
    }),
  );
  return true;
}

function clearTwoFactorCookie(response: Response, request: Request) {
  const names = cookieNames(request);
  response.headers.append(
    "set-cookie",
    serializeCookie(names.twoFactor, "", { maxAge: 0, secure: names.secure }),
  );
}

function readSession(request: Request, env: Environment) {
  const names = cookieNames(request);
  const value = readCookie(request, names.session);
  return value ? decodeSession(value, env) : null;
}

async function requestCore<T>(
  path: string,
  init: RequestInit,
  dependencies: Dependencies,
): Promise<
  { envelope: CoreEnvelope<T>; response: Response } | { error: Response }
> {
  const baseUrl = resolveCoreBaseUrl(dependencies.env ?? process.env);
  if (!baseUrl) {
    return {
      error: authError(
        "core_not_configured",
        "sub2api user API is not configured.",
        503,
      ),
    };
  }

  let response: Response;
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    dependencies.timeoutMs ?? CORE_TIMEOUT_MS,
  );
  const abort = () => controller.abort();
  init.signal?.addEventListener("abort", abort, { once: true });
  try {
    response = await (dependencies.fetch ?? fetch)(`${baseUrl}${path}`, {
      ...init,
      redirect: "error",
      signal: controller.signal,
      headers: {
        accept: "application/json",
        ...(init.body ? { "content-type": "application/json" } : {}),
        ...init.headers,
      },
    });
  } catch {
    return {
      error: authError(
        "core_unavailable",
        "Authentication service is unavailable.",
        502,
      ),
    };
  } finally {
    clearTimeout(timeout);
    init.signal?.removeEventListener("abort", abort);
  }

  let envelope: CoreEnvelope<T>;
  try {
    envelope = (await response.json()) as CoreEnvelope<T>;
  } catch {
    return {
      error: authError(
        "core_invalid_response",
        "Authentication service returned an invalid response.",
        502,
      ),
    };
  }

  return { envelope, response };
}

function mapCoreFailure(result: {
  envelope: CoreEnvelope<unknown>;
  response: Response;
}) {
  const status = result.response.status;
  if (status === 401)
    return authError("invalid_credentials", "Invalid email or password.", 401);
  if (status === 429) {
    const response = authError(
      "too_many_requests",
      "Too many authentication attempts. Try again later.",
      429,
    );
    const retryAfter = result.response.headers.get("retry-after");
    if (retryAfter) response.headers.set("retry-after", retryAfter);
    return response;
  }
  if (status === 403)
    return authError("core_access_denied", "This account cannot sign in.", 403);
  return authError(
    "core_auth_failed",
    "Authentication service rejected the request.",
    502,
  );
}

function sanitizeUser(value: unknown): Sub2ApiSessionUser | null {
  if (!value || typeof value !== "object") return null;
  const user = value as Record<string, unknown>;
  if (
    typeof user.id !== "number" ||
    typeof user.email !== "string" ||
    typeof user.username !== "string" ||
    (user.role !== "admin" && user.role !== "user") ||
    typeof user.balance !== "number" ||
    typeof user.concurrency !== "number" ||
    (user.status !== "active" && user.status !== "disabled")
  ) {
    return null;
  }

  const allowedGroups = Array.isArray(user.allowed_groups)
    ? user.allowed_groups.filter(
        (group): group is number => typeof group === "number",
      )
    : null;
  const runMode =
    user.run_mode === "standard" || user.run_mode === "simple"
      ? user.run_mode
      : undefined;

  return {
    id: user.id,
    email: user.email,
    username: user.username,
    role: user.role,
    balance: user.balance,
    concurrency: user.concurrency,
    status: user.status,
    allowedGroups,
    ...(runMode ? { runMode } : {}),
  };
}

export async function handleSub2ApiLoginRequest(
  request: Request,
  dependencies: Dependencies = {},
) {
  const originError = requireSameOriginMutation(request);
  if (originError) return privateResponse(originError);

  const parsed = await readJsonObjectBody<{
    email?: unknown;
    password?: unknown;
  }>(request);
  if (!parsed.ok) return privateResponse(parsed.response);
  const email =
    typeof parsed.body.email === "string"
      ? parsed.body.email.trim().toLowerCase()
      : "";
  const password =
    typeof parsed.body.password === "string" ? parsed.body.password : "";
  if (
    !email ||
    !email.includes("@") ||
    !password ||
    email.length > 320 ||
    password.length > 1024
  ) {
    return privateResponse(
      apiErrorResponse(
        API_ERROR_CODES.invalidRequest,
        "Email and password are required.",
        400,
      ),
    );
  }

  const result = await requestCore<
    Partial<CoreAuthTokens> & {
      user?: unknown;
      requires_2fa?: boolean;
      temp_token?: string;
      user_email_masked?: string;
    }
  >(
    "/auth/login",
    {
      method: "POST",
      body: JSON.stringify({ email, password }),
      signal: request.signal,
    },
    dependencies,
  );
  if ("error" in result) return result.error;
  if (!result.response.ok || result.envelope.code !== 0)
    return mapCoreFailure(result);
  if (result.envelope.data?.requires_2fa) {
    const challenge = result.envelope.data;
    if (typeof challenge.temp_token !== "string" || !challenge.temp_token) {
      return authError(
        "core_invalid_response",
        "Authentication service returned an invalid response.",
        502,
      );
    }
    const response = Response.json(
      {
        authenticated: false,
        requiresTwoFactor: true,
        emailHint:
          typeof challenge.user_email_masked === "string"
            ? challenge.user_email_masked
            : undefined,
      },
      {
        status: 202,
        headers: { "cache-control": "private, no-store", vary: "Cookie" },
      },
    );
    if (
      !appendTwoFactorCookie(
        response,
        request,
        challenge.temp_token,
        dependencies.env ?? process.env,
      )
    ) {
      return authError(
        "core_session_not_configured",
        "Core session encryption is not configured.",
        503,
      );
    }
    return response;
  }

  const data = result.envelope.data;
  const user = sanitizeUser(data?.user);
  if (
    !data ||
    typeof data.access_token !== "string" ||
    !data.access_token ||
    typeof data.refresh_token !== "string" ||
    !data.refresh_token ||
    typeof data.expires_in !== "number" ||
    !Number.isFinite(data.expires_in) ||
    data.expires_in <= 0 ||
    !user
  ) {
    return authError(
      "core_invalid_response",
      "Authentication service returned an invalid response.",
      502,
    );
  }

  const response = Response.json(
    { authenticated: true, user },
    { headers: { "cache-control": "private, no-store", vary: "Cookie" } },
  );
  if (
    !appendSessionCookie(
      response,
      request,
      data as Required<CoreAuthTokens>,
      dependencies.env ?? process.env,
    )
  ) {
    return authError(
      "core_session_not_configured",
      "Core session encryption is not configured.",
      503,
    );
  }
  clearTwoFactorCookie(response, request);
  return response;
}

export async function handleSub2ApiSessionRequest(
  request: Request,
  dependencies: Dependencies = {},
) {
  const resolved = await resolveSub2ApiSessionUser(request, dependencies);
  if (!resolved.ok) return resolved.response;

  return Response.json(
    { authenticated: true, user: resolved.user },
    { headers: { "cache-control": "private, no-store", vary: "Cookie" } },
  );
}

export async function resolveSub2ApiSessionUser(
  request: Request,
  dependencies: Dependencies = {},
): Promise<
  { ok: true; user: Sub2ApiSessionUser } | { ok: false; response: Response }
> {
  const resolved = await resolveSub2ApiUserApiSession(request, dependencies);
  return resolved.ok ? { ok: true, user: resolved.session.user } : resolved;
}

export async function resolveSub2ApiUserApiSession(
  request: Request,
  dependencies: Dependencies = {},
): Promise<
  | { ok: true; session: Sub2ApiUserApiSession }
  | { ok: false; response: Response }
> {
  const env = dependencies.env ?? process.env;
  const session = readSession(request, env);
  if (!session)
    return {
      ok: false,
      response: authError("unauthorized", "Unauthorized", 401),
    };

  const result = await requestCore<unknown>(
    "/auth/me",
    {
      method: "GET",
      headers: { authorization: `Bearer ${session.accessToken}` },
      signal: request.signal,
    },
    dependencies,
  );
  if ("error" in result) return { ok: false, response: result.error };
  if (result.response.status === 401) {
    const response = authError("session_expired", "Session expired.", 401);
    clearSessionCookies(response, request);
    return { ok: false, response };
  }
  if (!result.response.ok || result.envelope.code !== 0) {
    return { ok: false, response: mapCoreFailure(result) };
  }
  const user = sanitizeUser(result.envelope.data);
  if (!user) {
    return {
      ok: false,
      response: authError(
        "core_invalid_response",
        "Authentication service returned an invalid response.",
        502,
      ),
    };
  }
  return {
    ok: true,
    session: {
      user,
      async request<T>(path: string, init: RequestInit = {}) {
        const result = await requestCore<T>(
          path,
          {
            ...init,
            headers: {
              authorization: `Bearer ${session.accessToken}`,
              ...init.headers,
            },
            signal: init.signal ?? request.signal,
          },
          dependencies,
        );
        if ("error" in result)
          return { ok: false as const, response: result.error };
        if (result.response.status === 401) {
          const response = authError(
            "session_expired",
            "Session expired.",
            401,
          );
          clearSessionCookies(response, request);
          return { ok: false as const, response };
        }
        if (
          !result.response.ok ||
          result.envelope.code !== 0 ||
          result.envelope.data === undefined
        ) {
          return { ok: false as const, response: mapCoreFailure(result) };
        }
        return { ok: true as const, data: result.envelope.data };
      },
    },
  };
}

export async function handleSub2ApiLogoutRequest(
  request: Request,
  dependencies: Dependencies = {},
) {
  const originError = requireSameOriginMutation(request);
  if (originError) return privateResponse(originError);
  const env = dependencies.env ?? process.env;
  const session = readSession(request, env);

  if (session) {
    await requestCore(
      "/auth/logout",
      {
        method: "POST",
        body: JSON.stringify({ refresh_token: session.refreshToken }),
        signal: request.signal,
      },
      dependencies,
    );
  }

  const response = Response.json(
    { authenticated: false },
    { headers: { "cache-control": "private, no-store", vary: "Cookie" } },
  );
  clearSessionCookies(response, request);
  clearTwoFactorCookie(response, request);
  return response;
}

export async function handleSub2ApiTwoFactorRequest(
  request: Request,
  dependencies: Dependencies = {},
) {
  const originError = requireSameOriginMutation(request);
  if (originError) return privateResponse(originError);
  const parsed = await readJsonObjectBody<{ code?: unknown }>(request);
  if (!parsed.ok) return privateResponse(parsed.response);
  const code =
    typeof parsed.body.code === "string" ? parsed.body.code.trim() : "";
  if (!/^\d{6}$/.test(code)) {
    return privateResponse(
      apiErrorResponse(
        API_ERROR_CODES.invalidRequest,
        "A six-digit authentication code is required.",
        400,
      ),
    );
  }

  const env = dependencies.env ?? process.env;
  const names = cookieNames(request);
  const encodedChallenge = readCookie(request, names.twoFactor);
  const tempToken = encodedChallenge
    ? decodeTwoFactorChallenge(encodedChallenge, env)
    : null;
  if (!tempToken)
    return authError(
      "two_factor_expired",
      "Two-factor authentication challenge expired.",
      401,
    );

  const result = await requestCore<
    Partial<CoreAuthTokens> & { user?: unknown }
  >(
    "/auth/login/2fa",
    {
      method: "POST",
      body: JSON.stringify({ temp_token: tempToken, totp_code: code }),
      signal: request.signal,
    },
    dependencies,
  );
  if ("error" in result) return result.error;
  if (!result.response.ok || result.envelope.code !== 0) {
    return result.response.status === 401 || result.response.status === 400
      ? authError(
          "invalid_two_factor_code",
          "Invalid or expired authentication code.",
          401,
        )
      : mapCoreFailure(result);
  }

  const data = result.envelope.data;
  const user = sanitizeUser(data?.user);
  if (
    !data ||
    typeof data.access_token !== "string" ||
    !data.access_token ||
    typeof data.refresh_token !== "string" ||
    !data.refresh_token ||
    typeof data.expires_in !== "number" ||
    !Number.isFinite(data.expires_in) ||
    data.expires_in <= 0 ||
    !user
  ) {
    return authError(
      "core_invalid_response",
      "Authentication service returned an invalid response.",
      502,
    );
  }

  const response = Response.json(
    { authenticated: true, user },
    { headers: { "cache-control": "private, no-store", vary: "Cookie" } },
  );
  if (
    !appendSessionCookie(
      response,
      request,
      data as Required<CoreAuthTokens>,
      env,
    )
  ) {
    return authError(
      "core_session_not_configured",
      "Core session encryption is not configured.",
      503,
    );
  }
  clearTwoFactorCookie(response, request);
  return response;
}
