import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getGitHubProviderConfig } from "./github-auth.server";

afterEach(() => vi.unstubAllGlobals());

async function runGitHubCallback(
  github: NonNullable<ReturnType<typeof getGitHubProviderConfig>>,
  origin = "http://localhost:3000",
) {
  const auth = betterAuth({
    baseURL: origin,
    secret: "github-tests-secret-at-least-32-characters",
    database: memoryAdapter({
      user: [],
      session: [],
      account: [],
      verification: [],
    }),
    socialProviders: { github },
    logger: { disabled: true },
    trustedOrigins: [origin],
  });
  const start = await auth.handler(
    new Request(`${origin}/api/auth/sign-in/social`, {
      method: "POST",
      headers: {
        origin,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        provider: "github",
        callbackURL: `${origin}/dashboard`,
        disableRedirect: true,
      }),
    }),
  );
  const state = new URL((await start.json()).url).searchParams.get("state")!;
  const cookie = start.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  vi.stubGlobal(
    "fetch",
    vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json({ access_token: "access-token", token_type: "Bearer" }),
      ),
  );
  const callback = await auth.handler(
    new Request(
      `${origin}/api/auth/callback/github?code=code&state=${encodeURIComponent(state)}`,
      { headers: { cookie } },
    ),
  );
  return { auth, callback };
}

describe("GitHub authentication configuration", () => {
  it.each([
    { clientId: undefined, clientSecret: undefined },
    { clientId: "id", clientSecret: undefined },
    { clientId: " ", clientSecret: "secret" },
  ])("does not enable a partially configured provider", (config) => {
    expect(getGitHubProviderConfig(() => config)).toBeNull();
  });
  it("enables the real authorization endpoint only with both credentials", async () => {
    const github = getGitHubProviderConfig(() => ({
      clientId: "github-fixture-id",
      clientSecret: "github-fixture-secret",
    }));
    expect(github).toMatchObject({
      clientId: "github-fixture-id",
      clientSecret: "github-fixture-secret",
    });
    const auth = betterAuth({
      baseURL: "http://localhost:3000",
      secret: "github-tests-secret-at-least-32-characters",
      database: memoryAdapter({
        user: [],
        session: [],
        account: [],
        verification: [],
      }),
      socialProviders: github ? { github } : {},
      logger: { disabled: true },
      advanced: { disableOriginCheck: false },
      trustedOrigins: ["http://localhost:3000"],
    });
    const response = await auth.handler(
      new Request("http://localhost:3000/api/auth/sign-in/social", {
        method: "POST",
        headers: {
          origin: "http://localhost:3000",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          provider: "github",
          callbackURL: "http://localhost:3000/dashboard",
          disableRedirect: true,
        }),
      }),
    );
    expect(response.status).toBe(200);
    const url = new URL((await response.json()).url);
    expect(url.origin + url.pathname).toBe(
      "https://github.com/login/oauth/authorize",
    );
    expect(url.searchParams.get("client_id")).toBe("github-fixture-id");
    expect(url.searchParams.get("redirect_uri")).toBe(
      "http://localhost:3000/api/auth/callback/github",
    );
    expect(url.searchParams.get("state")).toBeTruthy();
  });

  it("accepts only an email GitHub explicitly marks verified", async () => {
    const fetchGitHub = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          id: 42,
          login: "developer",
          name: "Developer",
          email: "public-unverified@example.test",
          avatar_url: "https://avatars.example.test/42",
        }),
      )
      .mockResolvedValueOnce(
        Response.json([
          {
            email: "verified@example.test",
            primary: true,
            verified: true,
          },
          {
            email: "public-unverified@example.test",
            primary: false,
            verified: false,
          },
        ]),
      );
    const github = getGitHubProviderConfig(
      () => ({ clientId: "id", clientSecret: "secret" }),
      fetchGitHub,
    )!;

    await expect(
      github.getUserInfo({ accessToken: "oauth-access-token" }),
    ).resolves.toMatchObject({
      user: {
        id: "42",
        email: "verified@example.test",
        emailVerified: true,
      },
    });
    expect(fetchGitHub).toHaveBeenCalledTimes(2);
  });

  it("prefers the verified primary email over a verified public profile email", async () => {
    const fetchGitHub = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          id: 42,
          login: "developer",
          name: "Developer",
          email: "public-secondary@example.test",
          avatar_url: null,
        }),
      )
      .mockResolvedValueOnce(
        Response.json([
          {
            email: "public-secondary@example.test",
            primary: false,
            verified: true,
          },
          {
            email: "primary@example.test",
            primary: true,
            verified: true,
          },
        ]),
      );
    const github = getGitHubProviderConfig(
      () => ({ clientId: "id", clientSecret: "secret" }),
      fetchGitHub,
    )!;

    await expect(
      github.getUserInfo({ accessToken: "oauth-access-token" }),
    ).resolves.toMatchObject({
      user: {
        email: "primary@example.test",
        emailVerified: true,
      },
    });
  });

  it("rejects GitHub login when no returned email is verified", async () => {
    const fetchGitHub = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          id: 42,
          login: "developer",
          name: null,
          email: "unverified@example.test",
          avatar_url: null,
        }),
      )
      .mockResolvedValueOnce(
        Response.json([
          {
            email: "unverified@example.test",
            primary: true,
            verified: false,
          },
        ]),
      );
    const github = getGitHubProviderConfig(
      () => ({ clientId: "id", clientSecret: "secret" }),
      fetchGitHub,
    )!;

    await expect(
      github.getUserInfo({ accessToken: "oauth-access-token" }),
    ).resolves.toBeNull();
  });

  it("does not create a session from an unverified GitHub callback", async () => {
    const fetchGitHub = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          id: 42,
          login: "developer",
          name: "Developer",
          email: "unverified@example.test",
          avatar_url: null,
        }),
      )
      .mockResolvedValueOnce(
        Response.json([
          {
            email: "unverified@example.test",
            primary: true,
            verified: false,
          },
        ]),
      );
    const github = getGitHubProviderConfig(
      () => ({ clientId: "id", clientSecret: "secret" }),
      fetchGitHub,
    )!;
    const { callback } = await runGitHubCallback(github);
    expect(callback.status).toBe(302);
    expect(
      new URL(callback.headers.get("location")!).searchParams.get("error"),
    ).toBeTruthy();
    expect(callback.headers.get("set-cookie") ?? "").not.toContain(
      "session_token",
    );
  });

  it.each(["http://localhost:3000", "http://127.0.0.1:3000"])(
    "creates a readable browser session after a verified GitHub callback on %s",
    async (origin) => {
      const fetchGitHub = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(
          Response.json({
            id: 42,
            login: "developer",
            name: "Developer",
            email: null,
            avatar_url: null,
          }),
        )
        .mockResolvedValueOnce(
          Response.json([
            {
              email: "verified@example.test",
              primary: true,
              verified: true,
            },
          ]),
        );
      const github = getGitHubProviderConfig(
        () => ({ clientId: "id", clientSecret: "secret" }),
        fetchGitHub,
      )!;
      const { auth, callback } = await runGitHubCallback(github, origin);

      expect(callback.status).toBe(302);
      expect(callback.headers.get("location")).toBe(`${origin}/dashboard`);
      const sessionCookie = callback.headers
        .getSetCookie()
        .find((value) => value.includes("session_token"));
      expect(sessionCookie).toBeDefined();
      expect(sessionCookie).not.toMatch(/domain=/i);

      const session = await auth.handler(
        new Request(`${origin}/api/auth/get-session`, {
          headers: { cookie: sessionCookie!.split(";")[0]! },
        }),
      );
      expect(session.status).toBe(200);
      await expect(session.json()).resolves.toMatchObject({
        user: { email: "verified@example.test" },
        session: { userId: expect.any(String) },
      });
    },
  );

  it("shares a timeout signal across GitHub requests and creates no session after cancellation", async () => {
    const controller = new AbortController();
    const seenSignals: AbortSignal[] = [];
    const fetchGitHub = vi.fn<typeof fetch>((_url, init) => {
      const signal = init?.signal;
      if (!signal) throw new Error("missing timeout signal");
      seenSignals.push(signal);
      return new Promise<Response>((_resolve, reject) => {
        signal.addEventListener(
          "abort",
          () => reject(new DOMException("timed out", "AbortError")),
          { once: true },
        );
      });
    });
    const github = getGitHubProviderConfig(
      () => ({ clientId: "id", clientSecret: "secret" }),
      fetchGitHub,
      () => controller.signal,
    )!;
    const callbackPromise = runGitHubCallback(github);
    await vi.waitFor(() => expect(fetchGitHub).toHaveBeenCalledTimes(2));
    controller.abort();

    const { callback } = await callbackPromise;
    expect(seenSignals).toEqual([controller.signal, controller.signal]);
    expect(callback.status).toBe(302);
    expect(
      new URL(callback.headers.get("location")!).searchParams.get("error"),
    ).toBeTruthy();
    expect(callback.headers.get("set-cookie") ?? "").not.toContain(
      "session_token",
    );
  });
});
