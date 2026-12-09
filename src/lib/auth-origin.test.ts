import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { describe, expect, it } from "vitest";
import { createAuthOriginResolver } from "./auth-origin";

const canonical = "http://127.0.0.1:3000";
const resolve = createAuthOriginResolver({
  NODE_ENV: "development",
  BETTER_AUTH_URL: canonical,
});
const request = (origin: string) =>
  new Request(`${origin}/api/auth/sign-in/social`);

describe("local auth origin selection", () => {
  it.each(["http://localhost:3000", canonical, "http://[::1]:3000"])(
    "accepts the exact loopback alias %s",
    (origin) => {
      expect(resolve(request(origin))).toBe(origin);
    },
  );
  it.each([
    "https://localhost:3000",
    "http://localhost:3001",
    "http://localhost.attacker.example:3000",
    "https://attacker.example",
  ])("does not add unconfigured origin %s", (origin) => {
    expect(resolve(request(origin))).toBe(canonical);
  });
  it("does not trust forwarded headers for auth origin selection", () => {
    expect(
      resolve(
        new Request(`${canonical}/api/auth/sign-in/social`, {
          headers: {
            "x-forwarded-host": "attacker.example",
            "x-forwarded-proto": "https",
          },
        }),
      ),
    ).toBe(canonical);
  });
  it.each(["production", "test", undefined])(
    "does not enable aliases in %s",
    (nodeEnv) => {
      const url =
        nodeEnv === "production" ? "https://gateway.example" : canonical;
      const resolveStrict = createAuthOriginResolver({
        NODE_ENV: nodeEnv,
        BETTER_AUTH_URL: url,
      });
      expect(resolveStrict(request("http://localhost:3000"))).toBe(url);
    },
  );
  it.each(["github", "google"] as const)(
    "keeps %s OAuth callback and cookie on each browser origin",
    async (provider) => {
      for (const origin of [canonical, "http://localhost:3000"]) {
        const appUrl = resolve(request(origin));
        const auth = betterAuth({
          baseURL: appUrl,
          advanced: { disableOriginCheck: false },
          secret: "test-origin-secret-at-least-32-characters-long",
          database: memoryAdapter({
            user: [],
            session: [],
            account: [],
            verification: [],
          }),
          trustedOrigins: [appUrl],
          socialProviders: {
            [provider]: {
              clientId: "test-client",
              clientSecret: "test-secret",
            },
          },
          logger: { disabled: true },
        });
        const post = (callerOrigin: string) =>
          auth.handler(
            new Request(`${origin}/api/auth/sign-in/social`, {
              method: "POST",
              headers: {
                origin: callerOrigin,
                cookie: "better-auth.session_token=test",
                "content-type": "application/json",
              },
              body: JSON.stringify({
                provider,
                callbackURL: `${origin}/dashboard`,
              }),
            }),
          );
        const response = await post(origin);
        expect(response.status).toBe(200);
        const body = await response.json();
        expect(new URL(body.url).searchParams.get("redirect_uri")).toBe(
          `${origin}/api/auth/callback/${provider}`,
        );
        expect(response.headers.getSetCookie().length).toBeGreaterThan(0);
        expect(response.headers.getSetCookie().join(";")).not.toMatch(
          /domain=/i,
        );
        expect((await post("https://attacker.example")).status).toBe(403);
        const otherLocal =
          origin === canonical ? "http://localhost:3000" : canonical;
        expect((await post(otherLocal)).status).toBe(403);
      }
    },
  );
});
