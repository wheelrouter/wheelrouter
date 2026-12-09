import {
  collapseDailyAppRankings,
  collapseDailyProviderRankings,
  collapseDailyRankings,
  createDatasetQuotaExceededResponse,
  createDatasetResponse,
  datasetAttachmentName,
  readDatasetDateRange,
  readDatasetFormat,
  readDatasetLimit,
  serializeRowsToCsv,
} from "#/lib/datasets-api.server";
import { createOpenApiDocument } from "#/lib/openapi-contract.server";

const datasetPaths = [
  "/datasets/rankings-daily",
  "/datasets/providers-daily",
  "/datasets/apps-daily",
] as const;

const requiredHeaders = [
  "cache-control",
  "x-dataset-ratelimit-limit",
  "x-dataset-ratelimit-remaining",
  "x-dataset-ratelimit-reset",
  "x-dataset-daily-limit",
  "x-dataset-daily-remaining",
  "x-dataset-as-of",
  "x-dataset-citation",
  "x-dataset-source",
  "x-dataset-version",
] as const;

const failures: Array<string> = [];

type OpenApiParameter = {
  description?: string;
  name?: string;
  schema?: {
    enum?: Array<unknown>;
    maximum?: number;
    type?: string;
  };
};

function expect(condition: unknown, message: string) {
  if (!condition) {
    failures.push(message);
  }
}

function getSuccessfulResponseHeaders(path: string) {
  const operation = createOpenApiDocument("http://localhost:3000").paths[path]?.get;
  const response = operation?.responses?.["200"] as
    | { headers?: Record<string, unknown> }
    | undefined;

  return {
    headers: response?.headers ?? {},
    operation,
  };
}

for (const path of datasetPaths) {
  const { headers, operation } = getSuccessfulResponseHeaders(path);

  expect(operation, `${path} is missing from the OpenAPI document`);
  expect(
    operation?.security === undefined,
    `${path} should stay bearer-compatible without advertising a session-only scheme`,
  );
  expect(
    (operation?.parameters as Array<OpenApiParameter> | undefined)?.some(
      (parameter) =>
        parameter.name === "start_date" &&
        typeof parameter.description === "string" &&
        parameter.description.includes("30 days"),
    ),
    `${path} start_date should document the 30-day dataset window`,
  );
  expect(
    (operation?.parameters as Array<OpenApiParameter> | undefined)?.some(
      (parameter) =>
        parameter.name === "format" &&
        Array.isArray(parameter.schema?.enum) &&
        parameter.schema.enum.includes("csv") &&
        parameter.schema.enum.includes("jsonl"),
    ),
    `${path} should document csv/jsonl dataset export formats`,
  );
  expect(
    (operation?.parameters as Array<OpenApiParameter> | undefined)?.some(
      (parameter) =>
        parameter.name === "limit" &&
        parameter.schema?.type === "integer" &&
        parameter.schema?.maximum === 1000,
    ),
    `${path} should document per-day dataset row limits`,
  );

  for (const header of requiredHeaders) {
    expect(headers[header], `${path} 200 response is missing ${header}`);
  }
}

const okWindow = readDatasetDateRange(
  new Request(
    "https://gateway.example/datasets/rankings-daily?start_date=2026-04-01&end_date=2026-04-30",
  ),
);

expect(!(okWindow instanceof Response), "30-day dataset window should parse");

const longWindow = readDatasetDateRange(
  new Request(
    "https://gateway.example/datasets/rankings-daily?start_date=2026-04-01&end_date=2026-05-01",
  ),
);

expect(longWindow instanceof Response, "31-day dataset window should be rejected");

if (longWindow instanceof Response) {
  const body = await longWindow.json();

  expect(longWindow.status === 400, "31-day dataset window should return HTTP 400");
  expect(
    body.error?.param === "start_date",
    "31-day dataset window should point the error at start_date",
  );
}

const invalidFormat = readDatasetFormat(
  new Request("https://gateway.example/datasets/rankings-daily?format=xlsx"),
);

expect(invalidFormat instanceof Response, "unknown dataset format should be rejected");

if (invalidFormat instanceof Response) {
  const body = await invalidFormat.json();

  expect(invalidFormat.status === 400, "unknown dataset format should return HTTP 400");
  expect(
    body.error?.param === "format",
    "unknown dataset format should point the error at format",
  );
}

const parsedLimit = readDatasetLimit(
  new Request("https://gateway.example/datasets/rankings-daily?limit=2"),
);

expect(parsedLimit === 2, "dataset limit should parse positive integers");

const missingLimit = readDatasetLimit(
  new Request("https://gateway.example/datasets/rankings-daily"),
);

expect(missingLimit === null, "missing dataset limit should preserve endpoint defaults");

const invalidLimit = readDatasetLimit(
  new Request("https://gateway.example/datasets/rankings-daily?limit=0"),
);

expect(invalidLimit instanceof Response, "dataset limit should reject zero");

if (invalidLimit instanceof Response) {
  const body = await invalidLimit.json();

  expect(invalidLimit.status === 400, "invalid dataset limit should return HTTP 400");
  expect(
    body.error?.param === "limit",
    "invalid dataset limit should point the error at limit",
  );
}

const perKeyQuotaResponse = createDatasetQuotaExceededResponse({
  dailyRequests: 10,
  minuteRequests: 30,
});
const perKeyQuotaBody = await perKeyQuotaResponse.json();

expect(perKeyQuotaResponse.status === 429, "per-key dataset quota should return HTTP 429");
expect(
  perKeyQuotaResponse.headers.get("x-dataset-ratelimit-remaining") === "0",
  "per-key dataset quota should expose zero minute-level remaining capacity",
);
expect(
  perKeyQuotaResponse.headers.get("x-dataset-daily-remaining") === "490",
  "per-key dataset quota should preserve account-level remaining capacity",
);
expect(
  perKeyQuotaBody.error?.type === "rate_limit_error",
  "per-key dataset quota should use the OpenAI-compatible rate_limit_error type",
);
expect(
  perKeyQuotaBody.error?.code === "dataset_rate_limit_exceeded",
  "per-key dataset quota should use the dataset_rate_limit_exceeded code",
);

const dailyQuotaResponse = createDatasetQuotaExceededResponse({
  dailyRequests: 500,
  minuteRequests: 1,
});
const dailyQuotaBody = await dailyQuotaResponse.json();

expect(dailyQuotaResponse.status === 429, "daily dataset quota should return HTTP 429");
expect(
  dailyQuotaResponse.headers.get("x-dataset-ratelimit-remaining") === "29",
  "daily dataset quota should preserve key-level remaining capacity",
);
expect(
  dailyQuotaResponse.headers.get("x-dataset-daily-remaining") === "0",
  "daily dataset quota should expose zero account-level remaining capacity",
);
expect(
  dailyQuotaBody.error?.type === "rate_limit_error",
  "daily dataset quota should use the OpenAI-compatible rate_limit_error type",
);
expect(
  dailyQuotaBody.error?.code === "dataset_daily_quota_exceeded",
  "daily dataset quota should use the dataset_daily_quota_exceeded code",
);

expect(
  serializeRowsToCsv([
    { app_categories: ["chat", "agent"], app_title: 'CSV "App"', requests: "1" },
  ]) ===
    'app_categories,app_title,requests\n"[""chat"",""agent""]","CSV ""App""",1\n',
  "CSV export should escape arrays, commas, and quotes predictably",
);

expect(
  datasetAttachmentName(
    "providers-daily",
    { startDate: "2026-04-01", endDate: "2026-04-30" },
    "csv",
  ) === 'attachment; filename="providers-daily_2026-04-01_2026-04-30.csv"',
  "CSV exports should include a stable attachment filename",
);

expect(
  datasetAttachmentName(
    "apps daily!",
    { startDate: "2026-04-01", endDate: "2026-04-30" },
    "jsonl",
  ) === 'attachment; filename="apps-daily-_2026-04-01_2026-04-30.jsonl"',
  "JSONL export filenames should be sanitized before reaching response headers",
);

expect(
  collapseDailyRankings(
    [
      { date: "2026-04-01", modelPermaslug: "b", totalTokens: "2" },
      { date: "2026-04-01", modelPermaslug: "a", totalTokens: "3" },
      { date: "2026-04-01", modelPermaslug: "c", totalTokens: "1" },
    ],
    2,
  ).map((row) => row.model_permaslug).join(",") === "a,b,other",
  "model dataset limits should keep top rows and preserve the synthetic other row",
);

expect(
  collapseDailyProviderRankings(
    [
      { avgLatencyMs: "10", date: "2026-04-01", errors: "0", provider: "a", requests: "1", totalTokens: "3" },
      { avgLatencyMs: "10", date: "2026-04-01", errors: "0", provider: "b", requests: "1", totalTokens: "2" },
      { avgLatencyMs: "10", date: "2026-04-01", errors: "0", provider: "c", requests: "1", totalTokens: "1" },
    ],
    2,
  ).length === 2,
  "provider dataset limits should cap rows per date",
);

expect(
  collapseDailyProviderRankings([
    {
      avgLatencyMs: null,
      date: "2026-04-01",
      errors: "0",
      provider: "without-samples",
      requests: "1",
      totalTokens: "1",
    },
  ])[0]?.avg_latency_ms === null,
  "provider datasets should preserve unknown latency as null instead of zero",
);

expect(
  collapseDailyAppRankings(
    [
      { appCategories: null, appId: "app-a", appTitle: "A", appUrl: "https://a.example", date: "2026-04-01", requests: "1", topModel: "openai/gpt-4.1-mini", topModelTokens: "3", topProvider: "openai", topProviderTokens: "3", totalTokens: "3" },
      { appCategories: null, appId: "app-b", appTitle: "B", appUrl: "https://b.example", date: "2026-04-01", requests: "1", topModel: "anthropic/claude-3.5-haiku", topModelTokens: "2", topProvider: "anthropic", topProviderTokens: "2", totalTokens: "2" },
    ],
    1,
  ).length === 1,
  "app dataset limits should cap rows per date",
);

const jsonDatasetResponse = createDatasetResponse(
  new Request("https://gateway.example/datasets/rankings-daily"),
  "rankings-daily",
  [{ date: "2026-04-01", model_permaslug: "other", total_tokens: "0" }],
  { startDate: "2026-04-01", endDate: "2026-04-30" },
);

expect(
  jsonDatasetResponse.headers.get("x-dataset-source") === "WheelRouter",
  "JSON dataset responses should expose the same metadata headers as file exports",
);

const csvDatasetResponse = createDatasetResponse(
  new Request("https://gateway.example/datasets/providers-daily?format=csv"),
  "providers-daily",
  [{ date: "2026-04-01", provider: "openai", requests: "1" }],
  { startDate: "2026-04-01", endDate: "2026-04-30" },
);

expect(
  csvDatasetResponse.headers
    .get("content-disposition")
    ?.includes("providers-daily_2026-04-01_2026-04-30.csv"),
  "CSV dataset responses should include a stable download filename",
);

const jsonlDatasetResponse = createDatasetResponse(
  new Request("https://gateway.example/datasets/apps-daily?format=jsonl"),
  "apps-daily",
  [{ date: "2026-04-01", app_url: "https://app.example", requests: "1" }],
  { startDate: "2026-04-01", endDate: "2026-04-30" },
);

expect(
  jsonlDatasetResponse.headers.get("content-type")?.startsWith("application/x-ndjson"),
  "JSONL dataset responses should use ndjson content type",
);

const appRankingsRows = [
  {
    app_id: 42,
    app_name: "Example App",
    rank: 1,
    top_model: "openai/gpt-4.1-mini",
    total_tokens: "1200",
  },
];
const appRankingsRange = {
  endDate: "2026-04-30",
  startDate: "2026-04-01",
};
const appRankingsCsvResponse = createDatasetResponse(
  new Request("https://gateway.example/datasets/app-rankings?format=csv"),
  "app-rankings",
  appRankingsRows,
  appRankingsRange,
);
const appRankingsJsonlResponse = createDatasetResponse(
  new Request("https://gateway.example/datasets/app-rankings?format=jsonl"),
  "app-rankings",
  appRankingsRows,
  appRankingsRange,
);

expect(
  appRankingsCsvResponse.headers.get("content-type")?.startsWith("text/csv") &&
    appRankingsCsvResponse.headers
      .get("content-disposition")
      ?.includes("app-rankings_2026-04-01_2026-04-30.csv") &&
    appRankingsCsvResponse.headers.get("x-dataset-source") === "WheelRouter",
  "app rankings CSV should expose file and dataset metadata headers",
);
expect(
  appRankingsJsonlResponse.headers
    .get("content-type")
    ?.startsWith("application/x-ndjson") &&
    (await appRankingsJsonlResponse.text()).includes('"app_name":"Example App"'),
  "app rankings JSONL should serialize one ranked app per line",
);

if (failures.length > 0) {
  console.error("Dataset contract check failed:");

  for (const failure of failures) {
    console.error(`- ${failure}`);
  }

  process.exit(1);
}

console.log(
  `Dataset contract check passed: ${datasetPaths.length} dataset endpoints verified.`,
);
