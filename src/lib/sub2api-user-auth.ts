import type { Sub2ApiSessionUser } from "./sub2api-user-auth.server";

type Authenticated = { authenticated: true; user: Sub2ApiSessionUser };
type TwoFactorRequired = {
  authenticated: false;
  requiresTwoFactor: true;
  emailHint?: string;
};

export class Sub2ApiAuthError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "Sub2ApiAuthError";
  }
}

async function readResponse<T>(response: Response): Promise<T> {
  const payload = (await response.json().catch(() => null)) as T | null;
  if (!response.ok) {
    const errorPayload =
      payload && typeof payload === "object"
        ? (payload as Record<string, unknown>)
        : null;
    const code =
      typeof errorPayload?.code === "string"
        ? errorPayload.code
        : "core_auth_failed";
    const message =
      typeof errorPayload?.error === "string"
        ? errorPayload.error
        : "Authentication request failed.";
    throw new Sub2ApiAuthError(code, message, response.status);
  }
  return payload as T;
}

export function createSub2ApiUserAuthClient(fetchImpl: typeof fetch = fetch) {
  const post = (path: string, body?: unknown) =>
    fetchImpl(`/api/product/auth/${path}`, {
      method: "POST",
      credentials: "same-origin",
      headers:
        body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  return {
    async login(email: string, password: string) {
      return readResponse<Authenticated | TwoFactorRequired>(
        await post("login", { email, password }),
      );
    },
    async completeTwoFactor(code: string) {
      return readResponse<Authenticated>(await post("two-factor", { code }));
    },
    async getSession() {
      return readResponse<Authenticated>(
        await fetchImpl("/api/product/auth/session", {
          credentials: "same-origin",
        }),
      );
    },
    async linkCurrentUser() {
      return readResponse<{
        linked: true;
        alreadyLinked: boolean;
        coreUser: { id: number; email: string };
      }>(await post("link"));
    },
    async getLinkStatus() {
      return readResponse<
        | { linked: false }
        | {
            linked: true;
            coreUser: { id: number; email: string };
            lastVerifiedAt: string;
          }
      >(
        await fetchImpl("/api/product/auth/link", {
          credentials: "same-origin",
        }),
      );
    },
    async getAccountSummary() {
      return readResponse<
        | { connected: false }
        | {
            connected: true;
            source: "sub2api";
            capturedAt: string;
            account: {
              id: number;
              email: string;
              status: "active" | "disabled";
              balance: number;
              concurrency: number;
              allowedGroups: number[] | null;
            };
            routing: {
              enabled: boolean;
              providers: string[];
              status:
                | "disabled"
                | "account_disabled"
                | "no_provider_groups"
                | "readiness_unavailable"
                | "ready_for_controlled_test";
              supplierStatus: "requires_admin_verification";
            };
          }
      >(
        await fetchImpl("/api/product/account/summary", {
          credentials: "same-origin",
        }),
      );
    },
    async logout() {
      return readResponse<{ authenticated: false }>(await post("logout"));
    },
  };
}

export const sub2ApiUserAuthClient = createSub2ApiUserAuthClient();
