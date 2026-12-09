import { describe, expect, it } from "vitest";

import { evaluateSocialAuthReadiness } from "./social-auth-readiness";

describe("social auth readiness", () => {
  it("reports both providers as disabled with an empty injected environment", () => {
    expect(evaluateSocialAuthReadiness({})).toEqual({
      providers: [
        {
          provider: "google",
          status: "disabled",
          blockers: [],
          credential_state: {
            client_id: "missing",
            client_secret: "missing",
          },
          next_actions: [],
          credentials_configured: false,
          public_enabled: false,
          ready: false,
        },
        {
          provider: "github",
          status: "disabled",
          blockers: [],
          credential_state: {
            client_id: "missing",
            client_secret: "missing",
          },
          next_actions: [],
          credentials_configured: false,
          public_enabled: false,
          ready: false,
        },
      ],
      summary: { ready: 0, blocked: 0, disabled: 2 },
      ready: false,
    });
  });

  it("evaluates Google and GitHub independently", () => {
    const report = evaluateSocialAuthReadiness({
      GOOGLE_CLIENT_ID: "google-client-id",
      GOOGLE_CLIENT_SECRET: "google-client-secret",
      GITHUB_CLIENT_ID: "github-client-id",
      VITE_AUTH_SOCIAL_PROVIDERS: "github, google",
    });

    expect(report.providers).toEqual([
      {
        provider: "google",
        status: "ready",
        blockers: [],
        credential_state: {
          client_id: "configured",
          client_secret: "configured",
        },
        next_actions: [],
        credentials_configured: true,
        public_enabled: true,
        ready: true,
      },
      {
        provider: "github",
        status: "partial_credentials",
        blockers: ["client_secret_missing"],
        credential_state: {
          client_id: "configured",
          client_secret: "missing",
        },
        next_actions: ["configure_client_secret"],
        credentials_configured: false,
        public_enabled: true,
        ready: false,
      },
    ]);
    expect(report.summary).toEqual({ ready: 1, blocked: 1, disabled: 0 });
    expect(report.ready).toBe(false);
  });

  it("is ready when one provider is ready and the other is intentionally disabled", () => {
    const report = evaluateSocialAuthReadiness({
      GOOGLE_CLIENT_ID: "google-client-id",
      GOOGLE_CLIENT_SECRET: "google-client-secret",
      VITE_AUTH_SOCIAL_PROVIDERS: "google",
    });

    expect(report.providers.map(({ provider, status }) => ({ provider, status })))
      .toEqual([
        { provider: "google", status: "ready" },
        { provider: "github", status: "disabled" },
      ]);
    expect(report.ready).toBe(true);
  });

  it("distinguishes complete credentials hidden by the public flag", () => {
    const [google, github] = evaluateSocialAuthReadiness({
      GOOGLE_CLIENT_ID: "google-client-id",
      GOOGLE_CLIENT_SECRET: "google-client-secret",
      VITE_AUTH_SOCIAL_PROVIDERS: "github",
    }).providers;

    expect(google).toMatchObject({
      provider: "google",
      status: "public_flag_missing",
      blockers: ["public_provider_disabled"],
      next_actions: ["enable_public_provider"],
      credentials_configured: true,
      public_enabled: false,
      ready: false,
    });
    expect(github).toMatchObject({
      provider: "github",
      status: "partial_credentials",
      blockers: ["client_id_missing", "client_secret_missing"],
      next_actions: ["configure_client_id", "configure_client_secret"],
      public_enabled: true,
    });
  });

  it.each([
    ["whitespace", "client id"],
    ["control character", "client-id\nprivate"],
    ["placeholder", "replace-me"],
    ["placeholder token", "your-client-id"],
    ["all-x placeholder", "XXX"],
  ])("rejects %s credential values", (_description, clientId) => {
    const [google] = evaluateSocialAuthReadiness({
      GOOGLE_CLIENT_ID: clientId,
      GOOGLE_CLIENT_SECRET: "valid-secret-value",
      VITE_AUTH_SOCIAL_PROVIDERS: "google",
    }).providers;

    expect(google).toEqual({
      provider: "google",
      status: "partial_credentials",
      blockers: ["client_id_invalid"],
      credential_state: {
        client_id: "invalid",
        client_secret: "configured",
      },
      next_actions: ["replace_invalid_client_id"],
      credentials_configured: false,
      public_enabled: true,
      ready: false,
    });
  });

  it("reports every partial credential independently with bounded actions", () => {
    const [, github] = evaluateSocialAuthReadiness({
      GITHUB_CLIENT_ID: "replace-me",
      VITE_AUTH_SOCIAL_PROVIDERS: "github",
    }).providers;

    expect(github).toMatchObject({
      status: "partial_credentials",
      blockers: ["client_id_invalid", "client_secret_missing"],
      credential_state: {
        client_id: "invalid",
        client_secret: "missing",
      },
      next_actions: [
        "replace_invalid_client_id",
        "configure_client_secret",
      ],
    });
  });

  it("rejects unsafe public flags instead of partially parsing them", () => {
    const report = evaluateSocialAuthReadiness({
      GOOGLE_CLIENT_ID: "google-client-id",
      GOOGLE_CLIENT_SECRET: "google-client-secret",
      GITHUB_CLIENT_ID: "github-client-id",
      GITHUB_CLIENT_SECRET: "github-client-secret",
      VITE_AUTH_SOCIAL_PROVIDERS: "google,github\u0000ignored",
    });

    expect(report.providers.map(({ provider, status }) => ({ provider, status })))
      .toEqual([
        { provider: "google", status: "public_flag_missing" },
        { provider: "github", status: "public_flag_missing" },
      ]);
  });

  it("never returns credential values, lengths, or environment variable names", () => {
    const clientId = "private-google-client-id";
    const clientSecret = "private-google-client-secret";
    const report = evaluateSocialAuthReadiness({
      GOOGLE_CLIENT_ID: clientId,
      GOOGLE_CLIENT_SECRET: clientSecret,
      VITE_AUTH_SOCIAL_PROVIDERS: "google",
    });
    const serialized = JSON.stringify(report);

    expect(serialized).not.toContain(clientId);
    expect(serialized).not.toContain(clientSecret);
    expect(serialized).not.toMatch(/GOOGLE_CLIENT|GITHUB_CLIENT|length/i);
    expect(Object.isFrozen(report)).toBe(true);
    expect(Object.isFrozen(report.providers)).toBe(true);
    expect(Object.isFrozen(report.summary)).toBe(true);
    expect(Object.isFrozen(report.providers[0])).toBe(true);
    expect(Object.isFrozen(report.providers[0].blockers)).toBe(true);
    expect(Object.isFrozen(report.providers[0].credential_state)).toBe(true);
    expect(Object.isFrozen(report.providers[0].next_actions)).toBe(true);
  });

  it("uses only the injected record", () => {
    const original = process.env.GOOGLE_CLIENT_ID;
    process.env.GOOGLE_CLIENT_ID = "process-client-id-must-not-be-read";
    try {
      expect(evaluateSocialAuthReadiness({}).providers[0].status).toBe(
        "disabled",
      );
    } finally {
      if (original === undefined) delete process.env.GOOGLE_CLIENT_ID;
      else process.env.GOOGLE_CLIENT_ID = original;
    }
  });
});
