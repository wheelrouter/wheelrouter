const baseUrl = (process.env.SMOKE_BASE_URL ?? "http://127.0.0.1:3000").replace(
  /\/$/,
  "",
);

const assertions = [];

const [publicModels, openAiModels, publicCount, openAiCount] =
  await Promise.all([
    readJson("/api/v1/models"),
    readJson("/v1/models"),
    readJson("/api/v1/models/count"),
    readJson("/v1/models/count"),
  ]);

record("public_models_returns_data", Array.isArray(publicModels.body.data));
record(
  "openai_models_returns_list_object",
  openAiModels.body.object === "list",
);
record("openai_models_returns_data", Array.isArray(openAiModels.body.data));

const publicIds = publicModels.body.data.map((model) => model.id);
const openAiIds = openAiModels.body.data.map((model) => model.id);
record("model_aliases_return_the_same_ids", sameValues(publicIds, openAiIds));
record("model_catalog_is_not_empty", publicIds.length > 0);
record(
  "model_ids_are_provider_qualified",
  publicIds.every((id) => typeof id === "string" && id.includes("/")),
);
record(
  "model_catalog_has_unique_ids",
  new Set(publicIds).size === publicIds.length,
);

for (const response of [publicModels, openAiModels]) {
  record(
    `${response.path}_uses_json_content_type`,
    response.contentType.includes("application/json"),
  );
}

record(
  "count_aliases_return_the_same_payload",
  JSON.stringify(publicCount.body) === JSON.stringify(openAiCount.body),
);
record(
  "count_matches_returned_catalog",
  publicCount.body.data.count === publicIds.length,
  `count=${publicCount.body.data.count} rows=${publicIds.length}`,
);
record(
  "count_contract_is_self_consistent",
  publicCount.body.data.total >= publicCount.body.data.count &&
    typeof publicCount.body.data.filtered === "boolean" &&
    publicCount.body.data.providers > 0,
);

const targetModelId = publicIds[0];
const query = `?q=${encodeURIComponent(targetModelId)}`;
const [
  filteredPublic,
  filteredOpenAi,
  filteredPublicCount,
  filteredOpenAiCount,
] = await Promise.all([
  readJson(`/api/v1/models${query}`),
  readJson(`/v1/models${query}`),
  readJson(`/api/v1/models/count${query}`),
  readJson(`/v1/models/count${query}`),
]);
const filteredPublicIds = filteredPublic.body.data.map((model) => model.id);
const filteredOpenAiIds = filteredOpenAi.body.data.map((model) => model.id);
record(
  "search_filters_both_model_aliases_identically",
  sameValues(filteredPublicIds, filteredOpenAiIds),
);
record(
  "search_keeps_the_requested_model",
  filteredPublicIds.includes(targetModelId),
);
record(
  "search_narrows_the_catalog",
  filteredPublicIds.length > 0 && filteredPublicIds.length < publicIds.length,
);
record(
  "filtered_count_aliases_match",
  JSON.stringify(filteredPublicCount.body) ===
    JSON.stringify(filteredOpenAiCount.body),
);
record(
  "filtered_count_matches_filtered_rows",
  filteredPublicCount.body.data.filtered === true &&
    filteredPublicCount.body.data.count === filteredPublicIds.length,
);

const [invalidPublic, invalidOpenAi] = await Promise.all([
  readJson("/api/v1/models?provider=not-a-provider", 400),
  readJson("/v1/models?provider=not-a-provider", 400),
]);
record(
  "invalid_filters_use_the_same_error_contract",
  invalidPublic.body.error.code === "invalid_provider" &&
    invalidOpenAi.body.error.code === "invalid_provider" &&
    invalidPublic.body.error.param === "provider" &&
    invalidOpenAi.body.error.param === "provider",
);

const [publicRss, openAiRss, chatRss] = await Promise.all([
  readText("/api/v1/models?use_rss=true"),
  readText("/v1/models?use_rss=true"),
  readText("/api/v1/models?use_rss=true&use_rss_chat_links=true"),
]);
record(
  "rss_aliases_use_the_same_catalog",
  publicRss.body === openAiRss.body,
);
record(
  "rss_uses_the_declared_content_type",
  publicRss.contentType.includes("application/rss+xml"),
);
record(
  "rss_item_count_matches_json_catalog",
  countMatches(publicRss.body, "<item>") === publicIds.length,
);
record(
  "rss_contains_the_first_model_identity",
  publicRss.body.includes(`<guid isPermaLink="false">${targetModelId}</guid>`),
);
record(
  "rss_default_links_open_model_details",
  publicRss.body.includes(`/models/${targetModelId}`),
);
record(
  "rss_chat_links_preserve_the_model_id",
  chatRss.body.includes(`/chat?model=${encodeURIComponent(targetModelId)}`),
);

console.log(
  JSON.stringify(
    {
      assertions: assertions.length,
      models: publicIds.length,
      object: "model_discovery_alias_gate",
      status: "passed",
    },
    null,
    2,
  ),
);

async function readJson(path, expectedStatus = 200) {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: { accept: "application/json" },
  });
  if (response.status !== expectedStatus) {
    throw new Error(
      `${path} returned HTTP ${response.status}; expected ${expectedStatus}`,
    );
  }
  return {
    body: await response.json(),
    contentType: response.headers.get("content-type") ?? "",
    path: path.replaceAll("/", "_").replace(/^_/, ""),
  };
}

async function readText(path) {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: { accept: "application/rss+xml" },
  });
  if (!response.ok) {
    throw new Error(`${path} returned HTTP ${response.status}`);
  }
  return {
    body: await response.text(),
    contentType: response.headers.get("content-type") ?? "",
  };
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

function countMatches(value, token) {
  return value.split(token).length - 1;
}
