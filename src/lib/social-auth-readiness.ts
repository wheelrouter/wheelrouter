const SOCIAL_AUTH_PROVIDERS = ["google", "github"] as const;

const PROVIDER_ENVIRONMENT = {
  google: {
    clientId: "GOOGLE_CLIENT_ID",
    clientSecret: "GOOGLE_CLIENT_SECRET",
  },
  github: {
    clientId: "GITHUB_CLIENT_ID",
    clientSecret: "GITHUB_CLIENT_SECRET",
  },
} as const;

const PLACEHOLDER_PATTERN =
  /(?:^|[-_.])(?:change-?me|dummy|example|fixme|insert(?:-here)?|placeholder|replace-(?:me|with)|tbd|test|todo|your-(?:client-(?:id|secret)|id|secret))(?:$|[-_.])/i;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f-\u009f]/;
const WHITESPACE_PATTERN = /\s/u;

export type SocialAuthProvider = (typeof SOCIAL_AUTH_PROVIDERS)[number];

export type SocialAuthReadinessStatus =
  | "disabled"
  | "partial_credentials"
  | "public_flag_missing"
  | "ready";

export type SocialAuthReadinessBlocker =
  | "client_id_missing"
  | "client_id_invalid"
  | "client_secret_missing"
  | "client_secret_invalid"
  | "public_provider_disabled";

export type SocialAuthReadinessAction =
  | "configure_client_id"
  | "replace_invalid_client_id"
  | "configure_client_secret"
  | "replace_invalid_client_secret"
  | "enable_public_provider";

export type SocialAuthCredentialState =
  | "missing"
  | "invalid"
  | "configured";

type SocialAuthEnvironmentVariable =
  | "GOOGLE_CLIENT_ID"
  | "GOOGLE_CLIENT_SECRET"
  | "GITHUB_CLIENT_ID"
  | "GITHUB_CLIENT_SECRET"
  | "VITE_AUTH_SOCIAL_PROVIDERS";

export type SocialAuthEnvironment = Readonly<
  Partial<Record<SocialAuthEnvironmentVariable, unknown>>
>;

export type SocialAuthProviderReadiness = Readonly<{
  provider: SocialAuthProvider;
  status: SocialAuthReadinessStatus;
  blockers: ReadonlyArray<SocialAuthReadinessBlocker>;
  credential_state: Readonly<{
    client_id: SocialAuthCredentialState;
    client_secret: SocialAuthCredentialState;
  }>;
  next_actions: ReadonlyArray<SocialAuthReadinessAction>;
  credentials_configured: boolean;
  public_enabled: boolean;
  ready: boolean;
}>;

export type SocialAuthReadiness = Readonly<{
  providers: ReadonlyArray<SocialAuthProviderReadiness>;
  summary: Readonly<{
    ready: number;
    blocked: number;
    disabled: number;
  }>;
  ready: boolean;
}>;

type CredentialState = "missing" | "invalid" | "valid";

/**
 * Evaluates only caller-supplied values and returns a bounded, secret-free
 * report suitable for logs and readiness endpoints.
 */
export function evaluateSocialAuthReadiness(
  environment: SocialAuthEnvironment,
): SocialAuthReadiness {
  const publicProviders = readPublicProviders(
    environment.VITE_AUTH_SOCIAL_PROVIDERS,
  );
  const providers = Object.freeze(
    SOCIAL_AUTH_PROVIDERS.map((provider) =>
      evaluateProvider(provider, environment, publicProviders.has(provider)),
    ),
  );

  return Object.freeze({
    providers,
    summary: Object.freeze({
      ready: providers.filter((provider) => provider.ready).length,
      blocked: providers.filter(
        (provider) => !provider.ready && provider.status !== "disabled",
      ).length,
      disabled: providers.filter((provider) => provider.status === "disabled")
        .length,
    }),
    ready:
      providers.some((provider) => provider.ready) &&
      providers.every(
        (provider) => provider.ready || provider.status === "disabled",
      ),
  });
}

function evaluateProvider(
  provider: SocialAuthProvider,
  environment: SocialAuthEnvironment,
  publicEnabled: boolean,
): SocialAuthProviderReadiness {
  const variables = PROVIDER_ENVIRONMENT[provider];
  const clientId = readCredentialState(environment[variables.clientId]);
  const clientSecret = readCredentialState(
    environment[variables.clientSecret],
  );
  const blockers: SocialAuthReadinessBlocker[] = [];

  addCredentialBlocker(blockers, "client_id", clientId);
  addCredentialBlocker(blockers, "client_secret", clientSecret);

  const credentialsConfigured = clientId === "valid" && clientSecret === "valid";
  const credentialsSupplied = clientId !== "missing" || clientSecret !== "missing";

  let status: SocialAuthReadinessStatus;
  if (credentialsConfigured && publicEnabled) {
    status = "ready";
  } else if (credentialsConfigured) {
    status = "public_flag_missing";
    blockers.push("public_provider_disabled");
  } else if (publicEnabled || credentialsSupplied) {
    status = "partial_credentials";
  } else {
    status = "disabled";
    blockers.length = 0;
  }

  return Object.freeze({
    provider,
    status,
    blockers: Object.freeze(blockers),
    credential_state: Object.freeze({
      client_id: toPublicCredentialState(clientId),
      client_secret: toPublicCredentialState(clientSecret),
    }),
    next_actions: Object.freeze(blockers.map(blockerToAction)),
    credentials_configured: credentialsConfigured,
    public_enabled: publicEnabled,
    ready: status === "ready",
  });
}

function toPublicCredentialState(
  state: CredentialState,
): SocialAuthCredentialState {
  return state === "valid" ? "configured" : state;
}

function blockerToAction(
  blocker: SocialAuthReadinessBlocker,
): SocialAuthReadinessAction {
  switch (blocker) {
    case "client_id_missing":
      return "configure_client_id";
    case "client_id_invalid":
      return "replace_invalid_client_id";
    case "client_secret_missing":
      return "configure_client_secret";
    case "client_secret_invalid":
      return "replace_invalid_client_secret";
    case "public_provider_disabled":
      return "enable_public_provider";
  }
}

function addCredentialBlocker(
  blockers: SocialAuthReadinessBlocker[],
  credential: "client_id" | "client_secret",
  state: CredentialState,
): void {
  if (state !== "valid") blockers.push(`${credential}_${state}`);
}

function readCredentialState(value: unknown): CredentialState {
  if (value === undefined || value === null || value === "") return "missing";
  if (typeof value !== "string") return "invalid";
  if (
    WHITESPACE_PATTERN.test(value) ||
    CONTROL_CHARACTER_PATTERN.test(value) ||
    isObviousPlaceholder(value)
  ) {
    return "invalid";
  }
  return "valid";
}

function isObviousPlaceholder(value: string): boolean {
  const normalized = value.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return /^x+$/.test(normalized) || PLACEHOLDER_PATTERN.test(normalized);
}

function readPublicProviders(value: unknown): ReadonlySet<SocialAuthProvider> {
  const providers = new Set<SocialAuthProvider>();
  if (typeof value !== "string" || CONTROL_CHARACTER_PATTERN.test(value)) {
    return providers;
  }

  for (const candidate of value.split(",")) {
    const normalized = candidate.trim().toLowerCase();
    if (normalized === "google" || normalized === "github") {
      providers.add(normalized);
    }
  }
  return providers;
}
