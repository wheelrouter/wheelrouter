const AUTH_SMOKE_VARIABLES = [
  "SMOKE_AUTH_STORAGE_STATE",
  "SMOKE_AUTH_EMAIL",
  "SMOKE_AUTH_PASSWORD",
] as const;

const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_EMAIL_LENGTH = 254;
const MAX_PASSWORD_LENGTH = 1_024;
const MAX_STORAGE_STATE_PATH_LENGTH = 4_096;
const OBVIOUS_PLACEHOLDERS = new Set([
  "change-me",
  "changeme",
  "email@example.com",
  "example@example.com",
  "example",
  "password",
  "password123",
  "placeholder",
  "replace-me",
  "replace_me",
  "todo",
  "test",
  "test123",
  "your-email",
  "your-password",
  "your_email",
  "your_password",
]);

const STORAGE_STATE_PATH_PLACEHOLDER_PATTERN =
  /\$\{[^}]+\}|(?:^|\/)(?:change-?me|example|path\/to|placeholder|replace-?me|todo|your[-_](?:path|storage[-_]state))(?:\/|\.|$)/i;

export type GatewayCliAuthSmokeVariable = (typeof AUTH_SMOKE_VARIABLES)[number];

export type GatewayCliAuthSmokeEnvironment = Readonly<
  Partial<Record<GatewayCliAuthSmokeVariable, unknown>>
>;

export type GatewayCliAuthSmokePreflight = Readonly<{
  auth_method: "credentials" | "storage_state" | null;
  account_creation_attempted: false;
  auth_bypass_used: false;
  invalid_variables: ReadonlyArray<GatewayCliAuthSmokeVariable>;
  invited_account_required: true;
  missing_variables: ReadonlyArray<GatewayCliAuthSmokeVariable>;
  object: "gateway_cli_auth_smoke_preflight";
  status: "blocked" | "ready";
}>;

/**
 * Inspects caller-supplied environment values without reading process state or
 * retaining credential material in the returned report.
 */
export function createGatewayCliAuthSmokePreflight(
  environment: GatewayCliAuthSmokeEnvironment,
): GatewayCliAuthSmokePreflight {
  const missingVariables: GatewayCliAuthSmokeVariable[] = [];
  const invalidVariables: GatewayCliAuthSmokeVariable[] = [];
  const storageState = environment.SMOKE_AUTH_STORAGE_STATE;

  if (isPresent(storageState)) {
    if (isValidAuthSmokeValue("SMOKE_AUTH_STORAGE_STATE", storageState)) {
      return createReport("storage_state", [], []);
    }
    return createReport(null, [], ["SMOKE_AUTH_STORAGE_STATE"]);
  }

  for (const variable of ["SMOKE_AUTH_EMAIL", "SMOKE_AUTH_PASSWORD"] as const) {
    const value = environment[variable];
    if (!isPresent(value)) {
      missingVariables.push(variable);
      continue;
    }
    if (!isValidAuthSmokeValue(variable, value)) {
      invalidVariables.push(variable);
    }
  }

  const credentialsReady =
    !missingVariables.includes("SMOKE_AUTH_EMAIL") &&
    !missingVariables.includes("SMOKE_AUTH_PASSWORD") &&
    !invalidVariables.includes("SMOKE_AUTH_EMAIL") &&
    !invalidVariables.includes("SMOKE_AUTH_PASSWORD");

  if (credentialsReady) {
    return createReport("credentials", [], []);
  }

  return createReport(null, missingVariables, invalidVariables);
}

function createReport(
  authMethod: GatewayCliAuthSmokePreflight["auth_method"],
  missingVariables: GatewayCliAuthSmokeVariable[],
  invalidVariables: GatewayCliAuthSmokeVariable[],
): GatewayCliAuthSmokePreflight {
  const missing_variables = Object.freeze([...missingVariables]);
  const invalid_variables = Object.freeze([...invalidVariables]);
  return Object.freeze({
    account_creation_attempted: false as const,
    auth_method: authMethod,
    auth_bypass_used: false as const,
    invalid_variables,
    invited_account_required: true as const,
    missing_variables,
    object: "gateway_cli_auth_smoke_preflight" as const,
    status: authMethod === null ? ("blocked" as const) : ("ready" as const),
  });
}

export const inspectGatewayCliAuthSmokePreflight =
  createGatewayCliAuthSmokePreflight;

export function formatGatewayCliAuthSmokePreflight(
  preflight: GatewayCliAuthSmokePreflight,
): string {
  const status = readStatus(preflight.status);
  const authMethod = readAuthMethod(preflight.auth_method, status);
  const missingVariables = readVariableList(preflight.missing_variables);
  const invalidVariables = readVariableList(preflight.invalid_variables);
  if (
    preflight.invited_account_required !== true ||
    preflight.auth_bypass_used !== false ||
    preflight.account_creation_attempted !== false
  ) {
    throw new TypeError("Invalid auth smoke preflight report.");
  }

  return [
    `Auth smoke preflight: ${status.toUpperCase()}`,
    `Accepted auth method: ${authMethod ?? "none"}`,
    `Missing variables: ${formatVariables(missingVariables)}`,
    `Invalid variables: ${formatVariables(invalidVariables)}`,
    "Invited account required: yes",
    "Auth bypass used: no",
    "Account creation attempted: no",
  ].join("\n");
}

function isValidAuthSmokeValue(
  variable: GatewayCliAuthSmokeVariable,
  value: unknown,
): value is string {
  if (
    typeof value !== "string" ||
    value !== value.trim() ||
    CONTROL_CHARACTER_PATTERN.test(value) ||
    isObviousPlaceholder(value)
  ) {
    return false;
  }

  if (variable === "SMOKE_AUTH_EMAIL") {
    return value.length <= MAX_EMAIL_LENGTH && EMAIL_PATTERN.test(value);
  }
  if (variable === "SMOKE_AUTH_STORAGE_STATE") {
    return (
      value.length <= MAX_STORAGE_STATE_PATH_LENGTH &&
      value.startsWith("/") &&
      !STORAGE_STATE_PATH_PLACEHOLDER_PATTERN.test(value)
    );
  }
  return value.length <= MAX_PASSWORD_LENGTH;
}

function isPresent(value: unknown): boolean {
  return value !== undefined && value !== null && value !== "";
}

function isObviousPlaceholder(value: string): boolean {
  const normalized = value.toLowerCase();
  return (
    OBVIOUS_PLACEHOLDERS.has(normalized) ||
    /^[^@]+@example\.(?:com|net|org)$/.test(normalized) ||
    /^<[^>]+>$/.test(normalized) ||
    /^\$\{[^}]+\}$/.test(normalized)
  );
}

function formatVariables(
  variables: ReadonlyArray<GatewayCliAuthSmokeVariable>,
): string {
  return variables.length === 0 ? "none" : variables.join(", ");
}

function readStatus(input: unknown): GatewayCliAuthSmokePreflight["status"] {
  if (input !== "ready" && input !== "blocked") {
    throw new TypeError("Invalid auth smoke preflight report.");
  }
  return input;
}

function readAuthMethod(
  input: unknown,
  status: GatewayCliAuthSmokePreflight["status"],
): GatewayCliAuthSmokePreflight["auth_method"] {
  if (
    (status === "ready" &&
      input !== "credentials" &&
      input !== "storage_state") ||
    (status === "blocked" && input !== null)
  ) {
    throw new TypeError("Invalid auth smoke preflight report.");
  }
  return input as GatewayCliAuthSmokePreflight["auth_method"];
}

function readVariableList(
  input: unknown,
): ReadonlyArray<GatewayCliAuthSmokeVariable> {
  if (
    !Array.isArray(input) ||
    input.some(
      (value) =>
        value !== "SMOKE_AUTH_STORAGE_STATE" &&
        value !== "SMOKE_AUTH_EMAIL" &&
        value !== "SMOKE_AUTH_PASSWORD",
    )
  ) {
    throw new TypeError("Invalid auth smoke preflight report.");
  }
  return input;
}
