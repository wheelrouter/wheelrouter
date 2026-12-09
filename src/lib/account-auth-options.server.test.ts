import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createAccountAuthOptions } from "./account-auth-options.server";
import { InvalidPasswordResetTokenError } from "./account-password-reset.server";
import { createAuthEmailDelivery, type AuthEmail } from "./auth-email.server";
import { createInvitationDatabaseHooks } from "./invitation-policy.server";

const origin = "http://localhost:3000";
const email = "invited@example.test";
const password = "initial-password-fixture";
const newPassword = "replacement-password-fixture";

function fixture(
  options: {
    readAllowlist?: () => string | undefined;
    assertConfigured?: () => void;
    send?: (email: AuthEmail) => Promise<void>;
    privacyResponseFloorMs?: number;
    resetPassword?: (input: {
      token: string;
      newPassword: string;
    }) => Promise<void>;
  } = {},
) {
  const mailbox: AuthEmail[] = [];
  const auth = betterAuth({
    baseURL: origin,
    secret: "account-tests-secret-must-be-at-least-32-characters",
    database: memoryAdapter({
      user: [],
      account: [],
      session: [],
      verification: [],
    }),
    ...createAccountAuthOptions({
      appUrl: origin,
      delivery: {
        assertConfigured: options.assertConfigured ?? (() => {}),
        send:
          options.send ??
          (async (mail) => {
            mailbox.push(mail);
          }),
      },
      privacyResponseFloorMs: options.privacyResponseFloorMs,
      resetPassword: options.resetPassword,
    }),
    databaseHooks: createInvitationDatabaseHooks(
      options.readAllowlist ?? (() => email),
    ),
    trustedOrigins: [origin],
    advanced: { disableOriginCheck: false },
    logger: { disabled: true },
  });
  return { auth, mailbox };
}

function post(path: string, body: Record<string, unknown>) {
  return new Request(`${origin}/api/auth/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify(body),
  });
}
const signup = () =>
  post("sign-up/email", { email, password, name: "Developer" });
const login = (pass = password) =>
  post("sign-in/email", { email, password: pass });

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("account email lifecycle through Better Auth HTTP", () => {
  it("rejects callbacks without state and routes the user back to the login form", async () => {
    const { auth } = fixture();
    const response = await auth.handler(new Request(`${origin}/api/auth/callback/google?error=access_denied`));
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe(`${origin}/login?error=state_not_found`);
    expect(await auth.api.getSession({ headers: new Headers() })).toBeNull();
  });
  it("routes reset mutation through the configured atomic service and preserves invalid-token semantics", async () => {
    const calls: Array<{ token: string; newPassword: string }> = [];
    const { auth } = fixture({
      resetPassword: async (request) => {
        calls.push(request);
        if (request.token === "invalid") {
          throw new InvalidPasswordResetTokenError();
        }
      },
    });
    const reset = await auth.handler(
      post("reset-password", { token: "valid", newPassword }),
    );
    expect(reset.status).toBe(200);
    expect(await reset.json()).toEqual({ status: true });
    expect(calls).toEqual([{ token: "valid", newPassword }]);

    const invalid = await auth.handler(
      post("reset-password", { token: "invalid", newPassword }),
    );
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({ code: "INVALID_TOKEN" });
  });

  it("keeps reset delivery outages indistinguishable from an absent account and records no address or token", async () => {
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { auth } = fixture({
      send: async (mail) => {
        if (mail.purpose === "reset")
          throw new Error("private-email-and-token");
      },
    });
    await auth.handler(signup());
    const existing = await auth.handler(
      post("request-password-reset", { email }),
    );
    const absent = await auth.handler(
      post("request-password-reset", { email: "absent@example.test" }),
    );
    expect(existing.status).toBe(200);
    expect(await existing.json()).toEqual(await absent.json());
    expect(warning).toHaveBeenCalledWith("auth_email_delivery_failed", {
      purpose: "reset",
    });
    expect(JSON.stringify(warning.mock.calls)).not.toContain(email);
    expect(JSON.stringify(warning.mock.calls)).not.toContain(
      "private-email-and-token",
    );
  });

  it("keeps verification resend delivery outages indistinguishable from an absent account", async () => {
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    let failVerification = false;
    const { auth } = fixture({
      privacyResponseFloorMs: 10,
      send: async (mail) => {
        if (failVerification && mail.purpose === "verify") {
          throw new Error("private-provider-failure");
        }
      },
    });
    await auth.handler(signup());
    failVerification = true;

    const existing = await auth.handler(
      post("send-verification-email", { email }),
    );
    const absent = await auth.handler(
      post("send-verification-email", { email: "absent@example.test" }),
    );
    expect(existing.status).toBe(200);
    expect(await existing.json()).toEqual(await absent.json());
    expect(warning).toHaveBeenCalledWith("auth_email_delivery_failed", {
      purpose: "verify",
    });
    expect(JSON.stringify(warning.mock.calls)).not.toContain(email);
    expect(JSON.stringify(warning.mock.calls)).not.toContain(
      "private-provider-failure",
    );
  });

  it("applies the same bounded response-time floor to existing and absent reset requests", async () => {
    const { auth } = fixture({
      privacyResponseFloorMs: 80,
      send: async (mail) => {
        if (mail.purpose === "reset") {
          await new Promise((resolve) => setTimeout(resolve, 35));
        }
      },
    });
    await auth.handler(signup());

    const existingStartedAt = performance.now();
    const existing = await auth.handler(
      post("request-password-reset", { email }),
    );
    const existingElapsed = performance.now() - existingStartedAt;
    const absentStartedAt = performance.now();
    const absent = await auth.handler(
      post("request-password-reset", { email: "absent@example.test" }),
    );
    const absentElapsed = performance.now() - absentStartedAt;

    expect(await existing.json()).toEqual(await absent.json());
    expect(existingElapsed).toBeGreaterThanOrEqual(70);
    expect(absentElapsed).toBeGreaterThanOrEqual(70);
    expect(Math.abs(existingElapsed - absentElapsed)).toBeLessThan(50);
  });

  it("keeps reset responses identical for existing and absent email and rejects external redirect targets", async () => {
    const { auth, mailbox } = fixture();
    await auth.handler(signup());
    const existing = await auth.handler(
      post("request-password-reset", { email }),
    );
    const absent = await auth.handler(
      post("request-password-reset", { email: "absent@example.test" }),
    );
    expect(existing.status).toBe(absent.status);
    expect(await existing.json()).toEqual(await absent.json());
    expect(mailbox.filter((mail) => mail.purpose === "reset")).toHaveLength(1);
    for (const target of [
      "https://evil.example.test/reset-password",
      "//evil.example.test/reset-password",
    ]) {
      const blocked = await auth.handler(
        post("request-password-reset", { email, redirectTo: target }),
      );
      expect(blocked.status).toBe(403);
    }
    expect(mailbox.filter((mail) => mail.purpose === "reset")).toHaveLength(1);
  });

  it("expires verification and reset links, while repeated verification cannot create a login session", async () => {
    const { auth, mailbox } = fixture();
    await auth.handler(signup());
    const verificationLink = mailbox[0]!.url;
    await auth.handler(new Request(verificationLink));
    const repeated = await auth.handler(new Request(verificationLink));
    expect(repeated.status).toBe(302);
    expect(repeated.headers.get("set-cookie") ?? "").not.toContain(
      "session_token",
    );
    await auth.handler(post("request-password-reset", { email }));
    const resetLink = mailbox.find((mail) => mail.purpose === "reset")!.url;
    const callback = await auth.handler(new Request(resetLink));
    const token = new URL(callback.headers.get("location")!).searchParams.get(
      "token",
    );
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 3_601_000);
    const expiredVerification = await auth.handler(
      new Request(verificationLink),
    );
    expect(
      new URL(expiredVerification.headers.get("location")!).searchParams.get(
        "error",
      ),
    ).toBe("TOKEN_EXPIRED");
    const expiredReset = await auth.handler(
      post("reset-password", { token, newPassword }),
    );
    expect(expiredReset.status).toBe(400);
    expect(await expiredReset.json()).toMatchObject({ code: "INVALID_TOKEN" });
    expect((await auth.handler(login())).status).toBe(200);
  });

  it("rolls back failed-delivery signup and permits later verification resend after invitation removal", async () => {
    let fail = true;
    let allowlist: string | undefined = email;
    const mailbox: AuthEmail[] = [];
    const failing = createAuthEmailDelivery({ readConfig: () => ({}) });
    const { auth } = fixture({
      readAllowlist: () => allowlist,
      send: async (mail) => {
        if (fail) failing.assertConfigured();
        mailbox.push(mail);
      },
    });
    expect((await auth.handler(signup())).status).toBe(503);
    const denied = await auth.handler(login());
    expect(denied.status).toBe(401);
    fail = false;
    expect((await auth.handler(signup())).status).toBe(200);
    allowlist = undefined;
    expect(
      (await auth.handler(post("send-verification-email", { email }))).status,
    ).toBe(200);
    expect(mailbox).toHaveLength(2);
    await auth.handler(new Request(mailbox[0]!.url));
    expect((await auth.handler(login())).status).toBe(200);
    const newAccount = await auth.handler(
      post("sign-up/email", {
        email: "other@example.test",
        password,
        name: "Other",
      }),
    );
    expect(newAccount.status).toBe(403);
    expect(await newAccount.json()).toMatchObject({
      code: "INVITATION_REQUIRED",
    });
  });

  it("rejects mail-dependent operations before account lookup when delivery is unconfigured", async () => {
    let configured = false;
    const unavailable = createAuthEmailDelivery({ readConfig: () => ({}) });
    const { auth, mailbox } = fixture({
      assertConfigured: () => {
        if (!configured) unavailable.assertConfigured();
      },
    });
    for (const request of [
      signup(),
      post("request-password-reset", { email }),
      post("request-password-reset", { email: "absent@example.test" }),
      post("send-verification-email", { email }),
    ]) {
      const response = await auth.handler(request);
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({
        code: "AUTH_EMAIL_UNAVAILABLE",
      });
    }
    expect(mailbox).toHaveLength(0);
    configured = true;
    expect((await auth.handler(signup())).status).toBe(200);
    expect(mailbox).toHaveLength(1);
  });

  it("resets an existing account once and invalidates the old password and sessions even after invitation removal", async () => {
    let allowlist: string | undefined = email;
    const { auth, mailbox } = fixture({ readAllowlist: () => allowlist });
    await auth.handler(signup());
    await auth.handler(new Request(mailbox[0]!.url));
    const oldLogin = await auth.handler(login());
    const previousUser = (await oldLogin.json()).user;
    const cookie = oldLogin.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
    allowlist = undefined;

    const request = await auth.handler(
      post("request-password-reset", { email }),
    );
    expect(request.status).toBe(200);
    const mail = mailbox.find((item) => item.purpose === "reset")!;
    expect(mail).toBeDefined();
    const callback = await auth.handler(new Request(mail.url));
    const resetLocation = new URL(callback.headers.get("location")!);
    expect(resetLocation.origin + resetLocation.pathname).toBe(
      `${origin}/reset-password`,
    );
    const token = resetLocation.searchParams.get("token");
    expect(token).toBeTruthy();
    const reset = await auth.handler(
      post("reset-password", { token, newPassword }),
    );
    expect(reset.status).toBe(200);
    expect((await auth.handler(login())).status).toBe(401);
    const newLogin = await auth.handler(login(newPassword));
    expect(newLogin.status).toBe(200);
    expect((await newLogin.json()).user.id).toBe(previousUser.id);
    const session = await auth.handler(
      new Request(`${origin}/api/auth/get-session`, { headers: { cookie } }),
    );
    expect(await session.json()).toBeNull();
    const replay = await auth.handler(
      post("reset-password", { token, newPassword: "third-password-fixture" }),
    );
    expect(replay.status).toBe(400);
    expect(await replay.json()).toMatchObject({ code: "INVALID_TOKEN" });
  });

  it("delivers a verification link and requires verification before password login", async () => {
    const { auth, mailbox } = fixture();
    const registration = await auth.handler(signup());
    expect(registration.status).toBe(200);
    expect(registration.headers.get("set-cookie") ?? "").not.toContain(
      "session_token",
    );
    expect(mailbox).toHaveLength(1);
    expect(mailbox[0]).toMatchObject({ purpose: "verify", to: email });
    const unverified = await auth.handler(login());
    expect(unverified.status).toBe(403);
    expect(await unverified.json()).toMatchObject({
      code: "EMAIL_NOT_VERIFIED",
    });
    const verified = await auth.handler(new Request(mailbox[0]!.url));
    expect(verified.status).toBe(302);
    expect(verified.headers.get("location")).toBe(`${origin}/login?verified=1`);
    const signedIn = await auth.handler(login());
    expect(signedIn.status).toBe(200);
    expect(signedIn.headers.get("set-cookie")).toContain("session_token");
  });
});
