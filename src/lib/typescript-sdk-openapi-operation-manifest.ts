type OpenApiOperation = {
  operationId?: unknown;
  security?: unknown;
};

type OpenApiDocument = {
  paths?: Record<string, Record<string, OpenApiOperation> | undefined>;
};

export type SdkOperationManifestEntry = {
  auth: "optional" | "required";
  method: "DELETE" | "GET" | "PATCH" | "POST";
  operationId: string;
  path: string;
};

const supportedOperations = [
  { method: "get", path: "/v1/activity" },
  { method: "get", path: "/v1/cache/analytics" },
  { method: "get", path: "/v1/credits" },
  { method: "get", path: "/v1/endpoints/zdr" },
  { method: "get", path: "/v1/generation" },
  { method: "get", path: "/v1/key" },
  { method: "get", path: "/v1/keys" },
  { method: "post", path: "/v1/keys" },
  { method: "get", path: "/v1/keys/{id}" },
  { method: "delete", path: "/v1/keys/{id}" },
  { method: "patch", path: "/v1/keys/{id}" },
  { method: "get", path: "/v1/models" },
  { method: "get", path: "/v1/models/count" },
  { method: "get", path: "/v1/models/{author}/{slug}/endpoints" },
  { method: "get", path: "/v1/providers" },
  { method: "post", path: "/v1/chat/completions" },
  { method: "post", path: "/v1/completions" },
  { method: "post", path: "/v1/embeddings" },
  { method: "post", path: "/v1/responses" },
] as const;

function readAuthRequirement(
  security: unknown,
  operationLabel: string,
): SdkOperationManifestEntry["auth"] {
  if (!Array.isArray(security)) {
    throw new Error(`${operationLabel} must declare OpenAPI security`);
  }

  const permitsAnonymous = security.some(
    (entry) =>
      typeof entry === "object" &&
      entry !== null &&
      Object.keys(entry).length === 0,
  );
  const permitsBearer = security.some(
    (entry) =>
      typeof entry === "object" && entry !== null && "bearerAuth" in entry,
  );

  if (!permitsBearer) {
    throw new Error(`${operationLabel} must support bearerAuth`);
  }

  return permitsAnonymous ? "optional" : "required";
}

export function extractTypescriptSdkOperationManifest(
  document: OpenApiDocument,
): SdkOperationManifestEntry[] {
  return supportedOperations
    .map(({ method, path }) => {
      const operation = document.paths?.[path]?.[method];
      const operationLabel = `${method.toUpperCase()} ${path}`;
      if (!operation) {
        throw new Error(
          `${operationLabel} is missing from the OpenAPI contract`,
        );
      }
      if (
        typeof operation.operationId !== "string" ||
        operation.operationId.length === 0
      ) {
        throw new Error(`${operationLabel} must declare an operationId`);
      }

      return {
        auth: readAuthRequirement(operation.security, operationLabel),
        method: method.toUpperCase() as SdkOperationManifestEntry["method"],
        operationId: operation.operationId,
        path,
      };
    })
    .sort((left, right) => left.operationId.localeCompare(right.operationId));
}

export function renderTypescriptSdkOperationManifest(
  entries: readonly SdkOperationManifestEntry[],
): string {
  const serialized = entries
    .map(
      (entry) => `  {
    auth: ${JSON.stringify(entry.auth)},
    method: ${JSON.stringify(entry.method)},
    operationId: ${JSON.stringify(entry.operationId)},
    path: ${JSON.stringify(entry.path)},
  },`,
    )
    .join("\n");

  return `// This file is generated from src/lib/openapi-contract.server.ts.\n// Run \`pnpm sdk:typescript:generate\` to update it.\n\nexport const sdkOperationManifest = [\n${serialized}\n] as const;\n\nexport type SdkOperation = (typeof sdkOperationManifest)[number];\n`;
}
