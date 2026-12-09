const requestedBaseUrl = process.env.SMOKE_BASE_URL ?? "http://127.0.0.1:3000";
const assertions = [];
const surfaces = [];
let baseUrl;

try {
  baseUrl = normalizeLocalBaseUrl(requestedBaseUrl);
  const [
    openRouterModels,
    openAiModels,
    openApiJson,
    openApiYaml,
    unauthenticatedChat,
    unauthenticatedProviderChannels,
  ] = await Promise.all([
    readSurface("/api/v1/models", "application/json"),
    readSurface("/v1/models", "application/json"),
    readSurface("/openapi.json", "application/json"),
    readSurface("/openapi.yaml", "application/yaml"),
    readSurface("/v1/chat/completions", "application/json", {
      body: JSON.stringify({
        messages: [{ content: "Authentication boundary probe.", role: "user" }],
        model: "smoke/auth-boundary",
      }),
      headers: { "content-type": "application/json" },
      method: "POST",
    }),
    readSurface("/api/v1/provider-channels", "application/json"),
  ]);

  verifyModelSurface(openRouterModels, "openrouter");
  verifyModelSurface(openAiModels, "openai");

  if (openRouterModels.status === 200 && openAiModels.status === 200) {
    const openRouterIds = openRouterModels.body.data.map((model) => model.id);
    const openAiIds = openAiModels.body.data.map((model) => model.id);

    record(
      "model_aliases_return_the_same_catalog",
      sameValues(openRouterIds, openAiIds),
      `openrouter=${openRouterIds.length} openai=${openAiIds.length}`,
    );
  }

  verifyOpenApiJson(openApiJson);
  verifyOpenApiYaml(openApiYaml);
  verifyOpenApiRepresentations(openApiJson.body, openApiYaml.body);
  verifyProtectedSurface(unauthenticatedChat, "chat_completions");
  verifyProtectedSurface(
    unauthenticatedProviderChannels,
    "provider_channels_management",
  );

  console.log(
    JSON.stringify(
      {
        assertions: assertions.length,
        base_url: baseUrl.href,
        object: "public_api_surfaces_gate",
        status: "passed",
        surfaces,
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.error(
    JSON.stringify(
      {
        assertions: assertions.length,
        base_url: baseUrl?.href ?? "invalid-local-preview-url",
        error: error instanceof Error ? error.message : String(error),
        object: "public_api_surfaces_gate",
        status: "failed",
        surfaces,
      },
      null,
      2,
    ),
  );
  process.exitCode = 1;
}

function normalizeLocalBaseUrl(value) {
  const url = new URL(value);
  const localHosts = new Set(["127.0.0.1", "::1", "localhost"]);

  if (!localHosts.has(url.hostname)) {
    throw new Error(
      `SMOKE_BASE_URL must target a local preview; received host ${url.hostname}`,
    );
  }
  if (!new Set(["http:", "https:"]).has(url.protocol)) {
    throw new Error(`Unsupported SMOKE_BASE_URL protocol ${url.protocol}`);
  }
  if (url.username || url.password) {
    throw new Error("SMOKE_BASE_URL must not contain credentials");
  }

  url.pathname = url.pathname === "/" ? "" : url.pathname.replace(/\/$/, "");
  url.search = "";
  url.hash = "";
  return url;
}

async function readSurface(path, expectedContentType, requestInit = {}) {
  const headers = new Headers(requestInit.headers);
  headers.set("accept", expectedContentType);
  const response = await fetch(
    new URL(`${baseUrl.href}${path.replace(/^\//, "")}`),
    {
      ...requestInit,
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    },
  );
  const contentType = response.headers.get("content-type") ?? "";
  const bodyText = await response.text();
  let body = bodyText;

  if (contentType.includes("application/json")) {
    try {
      body = JSON.parse(bodyText);
    } catch {
      throw new Error(`${path} returned malformed JSON`);
    }
  }

  surfaces.push({
    content_type: contentType.split(";", 1)[0],
    method: requestInit.method ?? "GET",
    path,
    status: response.status,
  });
  record(
    `${slug(path)}_does_not_set_a_cookie`,
    !response.headers.has("set-cookie"),
  );

  return { body, contentType, path, response, status: response.status };
}

function verifyProtectedSurface(surface, name) {
  record(
    `${name}_uses_json_content_type`,
    surface.contentType.includes("application/json"),
    surface.contentType,
  );
  record(
    `${name}_fails_at_the_authentication_boundary`,
    surface.status === 401 || surface.status === 403,
    `HTTP ${surface.status}`,
  );
  record(
    `${name}_uses_json_error_envelope`,
    isPlainObject(surface.body?.error),
  );
  record(
    `${name}_has_stable_auth_error_fields`,
    typeof surface.body?.error?.message === "string" &&
      surface.body.error.message.length > 0 &&
      typeof surface.body.error.code === "string" &&
      surface.body.error.code.length > 0 &&
      typeof surface.body.error.type === "string" &&
      surface.body.error.type.length > 0,
  );
  record(
    `${name}_does_not_expose_sensitive_fields`,
    findSensitiveField(surface.body) === null,
    findSensitiveField(surface.body) ?? "",
  );
}

function verifyModelSurface(surface, envelope) {
  record(
    `${envelope}_models_uses_json_content_type`,
    surface.contentType.includes("application/json"),
    surface.contentType,
  );
  record(
    `${envelope}_models_returns_success_or_safe_auth_error`,
    surface.status === 200 || surface.status === 401 || surface.status === 403,
    `HTTP ${surface.status}`,
  );

  if (surface.status !== 200) {
    verifySafeAuthError(surface, envelope);
    return;
  }

  record(
    `${envelope}_models_has_data_array`,
    Array.isArray(surface.body?.data),
  );
  record(
    `${envelope}_models_catalog_is_not_empty`,
    surface.body.data.length > 0,
  );
  if (envelope === "openai") {
    record("openai_models_uses_list_envelope", surface.body.object === "list");
  } else {
    record(
      "openrouter_models_uses_plain_data_envelope",
      !Object.hasOwn(surface.body, "object"),
    );
  }

  record(
    `${envelope}_models_have_openai_compatible_identity`,
    surface.body.data.every(
      (model) =>
        isPlainObject(model) &&
        typeof model.id === "string" &&
        model.id.length > 0 &&
        model.object === "model" &&
        Number.isInteger(model.created) &&
        typeof model.owned_by === "string" &&
        model.owned_by.length > 0,
    ),
  );
  record(
    `${envelope}_models_have_unique_ids`,
    new Set(surface.body.data.map((model) => model.id)).size ===
      surface.body.data.length,
  );
  record(
    `${envelope}_models_do_not_expose_sensitive_fields`,
    findSensitiveField(surface.body) === null,
    findSensitiveField(surface.body) ?? "",
  );
}

function verifySafeAuthError(surface, envelope) {
  const error = surface.body?.error;
  record(
    `${envelope}_models_auth_error_has_error_object`,
    isPlainObject(error),
  );
  record(
    `${envelope}_models_auth_error_is_actionable`,
    typeof error?.message === "string" &&
      error.message.length > 0 &&
      (typeof error.code === "string" || typeof error.type === "string"),
  );
  record(
    `${envelope}_models_auth_error_has_no_sensitive_fields`,
    findSensitiveField(surface.body) === null,
    findSensitiveField(surface.body) ?? "",
  );
}

function verifyOpenApiJson(surface) {
  record(
    "openapi_json_returns_200",
    surface.status === 200,
    `HTTP ${surface.status}`,
  );
  record(
    "openapi_json_uses_json_content_type",
    surface.contentType.includes("application/json"),
    surface.contentType,
  );
  record("openapi_json_is_openapi_3", /^3\./.test(surface.body?.openapi));
  record(
    "openapi_json_documents_model_aliases",
    surface.body?.paths?.["/api/v1/models"]?.get?.operationId ===
      "listModels" &&
      surface.body?.paths?.["/v1/models"]?.get?.operationId ===
        "listModelsOpenAiAlias",
  );
  record(
    "openapi_json_documents_chat_compatibility",
    surface.body?.paths?.["/v1/chat/completions"]?.post?.operationId ===
      "createChatCompletionOpenAiAlias",
  );
  record(
    "openapi_json_declares_bearer_auth_without_credentials",
    Object.values(surface.body?.components?.securitySchemes ?? {}).some(
      (scheme) => scheme?.type === "http" && scheme?.scheme === "bearer",
    ) &&
      (surface.body?.servers ?? []).every((server) => {
        try {
          const url = new URL(server.url);
          return !url.username && !url.password;
        } catch {
          return false;
        }
      }),
  );
}

function verifyOpenApiYaml(surface) {
  record(
    "openapi_yaml_returns_200",
    surface.status === 200,
    `HTTP ${surface.status}`,
  );
  record(
    "openapi_yaml_uses_yaml_content_type",
    /(?:application|text)\/(?:ya?ml|x-yaml)/i.test(surface.contentType),
    surface.contentType,
  );
  record("openapi_yaml_is_openapi_3", /^openapi: 3\./m.test(surface.body));
  record(
    "openapi_yaml_documents_model_and_chat_paths",
    ["/api/v1/models:", "/v1/models:", "/v1/chat/completions:"].every((path) =>
      surface.body.includes(path),
    ),
  );
  record(
    "openapi_yaml_does_not_embed_url_credentials",
    !/https?:\/\/[^\s/@]+:[^\s/@]+@/i.test(surface.body),
  );
}

function verifyOpenApiRepresentations(json, yaml) {
  for (const [path, method] of [
    ["/api/v1/models", "get"],
    ["/v1/models", "get"],
    ["/v1/chat/completions", "post"],
  ]) {
    const operationId = json.paths[path][method].operationId;
    record(
      `openapi_yaml_matches_${slug(operationId)}`,
      yaml.includes(`operationId: ${operationId}`),
    );
  }
}

function findSensitiveField(value, path = "$") {
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      const result = findSensitiveField(value[index], `${path}[${index}]`);
      if (result) return result;
    }
    return null;
  }
  if (!isPlainObject(value)) return null;

  const forbidden = new Set([
    "api_key",
    "apiKey",
    "access_token",
    "authorization",
    "credential",
    "key_reference",
    "password",
    "plaintextKey",
    "refresh_token",
    "secret",
    "sessionToken",
  ]);
  for (const [key, child] of Object.entries(value)) {
    if (forbidden.has(key)) return `${path}.${key}`;
    const result = findSensitiveField(child, `${path}.${key}`);
    if (result) return result;
  }
  return null;
}

function record(name, passed, detail = "") {
  if (!passed) throw new Error(`${name}${detail ? `: ${detail}` : ""}`);
  assertions.push(name);
}

function sameValues(left, right) {
  return (
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  );
}

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function slug(value) {
  return value.replace(/^\//, "").replaceAll(/[^a-zA-Z0-9]+/g, "_");
}
