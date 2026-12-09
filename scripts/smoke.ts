import {
  assert,
  baseUrl,
  configureFetchProxy,
  expectJsonStatus,
  expectStatus,
  expectText,
  readOpenAICompatibleError,
} from "./smoke/http.ts";
import { smokeAuthenticatedDashboard } from "./smoke/dashboard.ts";
import { smokeByokManagementApi } from "./smoke/byok.ts";
import { smokePresetCreationEndpoints } from "./smoke/presets.ts";

const apiKey = process.env.SMOKE_API_KEY ?? process.env.LOCAL_DEMO_API_KEY;
const chatModel = process.env.SMOKE_CHAT_MODEL ?? "openai/gpt-4.1-mini";
const realChat = process.env.SMOKE_REAL_CHAT === "1";
const authEmail = process.env.SMOKE_AUTH_EMAIL;
const authPassword = process.env.SMOKE_AUTH_PASSWORD;
const authStorageStatePath = process.env.SMOKE_AUTH_STORAGE_STATE;
const DEFAULT_CHECK_TIMEOUT_MS = 60_000;
const smokeCheckTimeoutMs = readOptionalSafeInteger(
  process.env.SMOKE_CHECK_TIMEOUT_MS,
  DEFAULT_CHECK_TIMEOUT_MS,
);
const shouldLogProgress = process.env.SMOKE_PROGRESS !== "0";
const shouldSmokeAuthenticatedDashboard =
  process.env.SMOKE_DASHBOARD === "1" ||
  Boolean(authStorageStatePath) ||
  Boolean(authEmail && authPassword) ||
  baseUrl.startsWith("http://localhost:") ||
  baseUrl.startsWith("http://127.0.0.1:");

configureFetchProxy();

async function main() {
  const checks: Array<SmokeCheck> = [
    {
      name: "home",
      run: () => expectStatus("/", 200),
    },
    {
      name: "home content",
      run: () => expectText("/", "The Unified Interface For AI Models"),
    },
    {
      name: "models page",
      run: () => expectStatus("/models", 200),
    },
    {
      name: "fusion page",
      run: () => expectStatus("/fusion", 200),
    },
    {
      name: "fusion content",
      run: () =>
        expectText("/fusion", "Run multiple models side-by-side"),
    },
    {
      name: "enterprise page",
      run: () => expectStatus("/enterprise", 200),
    },
    {
      name: "enterprise content",
      run: () =>
        expectText(
          "/enterprise",
          "Operate model access with team controls and policy",
        ),
    },
    {
      name: "chat page",
      run: () => expectStatus("/chat", 200),
    },
    {
      name: "chat content",
      run: () => expectText("/chat", "WheelRouter Chat"),
    },
    {
      name: "labs page",
      run: () => expectStatus("/labs", 200),
    },
    {
      name: "labs content",
      run: () =>
        expectText(
          "/labs",
          "Experimental gateway capabilities before they become product",
        ),
    },
    {
      name: "announcements page",
      run: () => expectStatus("/announcements", 200),
    },
    {
      name: "announcements content",
      run: () =>
        expectText("/announcements", "Follow the gateway release track"),
    },
    {
      name: "support page",
      run: () => expectStatus("/support", 200),
    },
    {
      name: "support content",
      run: () =>
        expectText("/support", "Get routed to the right gateway help surface"),
    },
    {
      name: "support billing operations content",
      run: () => expectText("/support", "Account billing investigation links"),
    },
    {
      name: "support billing follow-up reasons content",
      run: () => expectText("/support", "Follow-up reasons"),
    },
    {
      name: "support billing alerts csv content",
      run: () => expectText("/support", "Alerts CSV"),
    },
    {
      name: "support billing alerts report content",
      run: () => expectText("/support", "Alerts report"),
    },
    {
      name: "support billing receipts csv content",
      run: () => expectText("/support", "Receipts CSV"),
    },
    {
      name: "support billing ledger report content",
      run: () => expectText("/support", "Ledger report"),
    },
    {
      name: "support billing receipts report content",
      run: () => expectText("/support", "Receipts report"),
    },
    {
      name: "support billing receipt reconciliation queue content",
      run: () => expectText("/support", "Receipt reconciliation queue"),
    },
    {
      name: "support billing receipt queue manifest content",
      run: () => expectText("/support", "Receipt support queue manifest"),
    },
    {
      name: "support billing all receipt support queue content",
      run: () => expectText("/support", "All receipt support queues"),
    },
    {
      name: "support billing all receipt queue filters",
      run: () => expectText("/support", "receipt_evidence_status=all"),
    },
    {
      name: "support billing all receipt queue report",
      run: () => expectText("/support", "receipt_support_action=all"),
    },
    {
      name: "support billing receipt support queue action content",
      run: () => expectText("/support", "review_ledger_receipt"),
    },
    {
      name: "support billing paid usage queue manifest content",
      run: () => expectText("/support", "Paid usage support queues"),
    },
    {
      name: "support billing all paid usage queue content",
      run: () => expectText("/support", "All paid usage queues"),
    },
    {
      name: "support billing paid usage queue filters",
      run: () => expectText("/support", "support_action=setup_payment_method"),
    },
    {
      name: "support billing api key risk queue manifest content",
      run: () => expectText("/support", "API key risk queues"),
    },
    {
      name: "support billing api key risk queue filters",
      run: () => expectText("/support", "code=budget_exhausted"),
    },
    {
      name: "support billing api key dashboard resolution link",
      run: () => expectText("/support", "/dashboard#api-keys"),
    },
    {
      name: "support billing api key remediation dry-run content",
      run: () =>
        expectText("/support", "POST /api/billing/key-risk-remediation"),
    },
    {
      name: "support billing heartbeat next input content",
      run: () => expectText("/support", "Heartbeat next input"),
    },
    {
      name: "support billing heartbeat next input endpoint",
      run: () => expectText("/support", "format=next-input"),
    },
    {
      name: "support billing heartbeat next input markdown content",
      run: () => expectText("/support", "Next-input Markdown"),
    },
    {
      name: "support billing heartbeat next input markdown endpoint",
      run: () => expectText("/support", "format=next-input-markdown"),
    },
    {
      name: "support billing heartbeat next input csv content",
      run: () => expectText("/support", "Next-input CSV"),
    },
    {
      name: "support billing heartbeat next input csv endpoint",
      run: () => expectText("/support", "format=next-input-csv"),
    },
    {
      name: "support billing runtime blockers content",
      run: () => expectText("/support", "Runtime blockers"),
    },
    {
      name: "support billing runtime blockers endpoint",
      run: () => expectText("/support", "format=runtime-blockers"),
    },
    {
      name: "support billing runtime blockers markdown endpoint",
      run: () => expectText("/support", "format=runtime-blockers-markdown"),
    },
    {
      name: "support billing runtime blockers csv endpoint",
      run: () => expectText("/support", "format=runtime-blockers-csv"),
    },
    {
      name: "support billing runtime remediation plan content",
      run: () => expectText("/support", "Runtime remediation plan"),
    },
    {
      name: "support billing runtime remediation plan endpoint",
      run: () => expectText("/support", "format=runtime-remediation-plan"),
    },
    {
      name: "support billing runtime remediation plan markdown endpoint",
      run: () =>
        expectText("/support", "format=runtime-remediation-plan-markdown"),
    },
    {
      name: "support billing runtime remediation plan csv endpoint",
      run: () =>
        expectText("/support", "format=runtime-remediation-plan-csv"),
    },
    {
      name: "support billing ready operator checklist content",
      run: () => expectText("/support", "Ready operator checklist"),
    },
    {
      name: "support billing ready operator checklist endpoint",
      run: () => expectText("/support", "format=operator-checklist"),
    },
    {
      name: "support billing ready operator checklist markdown content",
      run: () => expectText("/support", "Ready checklist Markdown"),
    },
    {
      name: "support billing ready operator checklist markdown endpoint",
      run: () => expectText("/support", "format=operator-checklist-markdown"),
    },
    {
      name: "support billing ready operator checklist jsonl content",
      run: () => expectText("/support", "Ready checklist JSONL"),
    },
    {
      name: "support billing ready operator checklist jsonl endpoint",
      run: () => expectText("/support", "format=operator-checklist-jsonl"),
    },
    {
      name: "support billing ready operator checklist csv content",
      run: () => expectText("/support", "Ready checklist CSV"),
    },
    {
      name: "support billing ready operator checklist csv endpoint",
      run: () => expectText("/support", "format=operator-checklist-csv"),
    },
    {
      name: "support billing operator execution receipt content",
      run: () => expectText("/support", "Execution receipt"),
    },
    {
      name: "support billing operator execution receipt endpoint",
      run: () => expectText("/support", "format=operator-execution-receipt"),
    },
    {
      name: "support billing operator execution receipt pending filter",
      run: () => expectOperatorExecutionReceiptFilter("pending", 30),
    },
    {
      name: "support billing operator execution receipt completed filter",
      run: () => expectOperatorExecutionReceiptFilter("completed", 20),
    },
    {
      name: "support billing operator execution receipt invalid filter",
      run: () => expectOperatorExecutionReceiptFilterError(),
    },
    {
      name: "support billing operator execution receipt markdown filter",
      run: () =>
        expectOperatorExecutionReceiptTextFilter(
          "/api/billing/support-tickets?severity=warning&format=operator-execution-receipt-markdown&work_item_status=ready&receipt_item_status=pending",
          "receipt_item_status_filter: pending",
        ),
    },
    {
      name: "support billing operator execution receipt csv filter",
      run: () =>
        expectOperatorExecutionReceiptTextFilter(
          "/api/billing/support-tickets?severity=warning&format=operator-execution-receipt-csv&work_item_status=ready&receipt_item_status=pending",
          "receipt_item_status_filter,source_receipt_items,filtered_items",
        ),
    },
    {
      name: "support billing operator status overrides content",
      run: () => expectText("/support", "Status overrides"),
    },
    {
      name: "support billing operator status overrides endpoint",
      run: () =>
        expectText("/support", "format=operator-execution-status-overrides"),
    },
    {
      name: "support billing operator status overrides pending filter",
      run: () => expectOperatorExecutionStatusOverridesFilter("pending", 30),
    },
    {
      name: "support billing operator status overrides markdown filter",
      run: () =>
        expectOperatorExecutionReceiptTextFilter(
          "/api/billing/support-tickets?severity=warning&format=operator-execution-status-overrides-markdown&work_item_status=ready&receipt_item_status=pending",
          "override_items: 20",
        ),
    },
    {
      name: "support billing operator status overrides csv filter",
      run: () =>
        expectOperatorExecutionReceiptTextFilter(
          "/api/billing/support-tickets?severity=warning&format=operator-execution-status-overrides-csv&work_item_status=ready&receipt_item_status=pending",
          "override_status,receipt_item_status_filter,source_receipt_items,override_items",
        ),
    },
    {
      name: "support billing operator status overrides report",
      run: () => expectOperatorExecutionStatusOverridesReport(),
    },
    {
      name: "support billing operator status overrides brief content",
      run: () => expectText("/support", "Status overrides brief"),
    },
    {
      name: "support billing operator status overrides brief endpoint",
      run: () =>
        expectText(
          "/support",
          "format=operator-execution-status-overrides-brief",
        ),
    },
    {
      name: "support billing operator status overrides brief",
      run: () => expectOperatorExecutionStatusOverridesBrief(),
    },
    {
      name: "support billing operator status overrides brief markdown",
      run: () =>
        expectOperatorExecutionReceiptTextFilter(
          "/api/billing/support-tickets?severity=warning&format=operator-execution-status-overrides-brief-markdown&work_item_status=ready&receipt_item_status=pending",
          "brief_status:",
        ),
    },
    {
      name: "support billing operator status overrides brief csv",
      run: () =>
        expectOperatorExecutionReceiptTextFilter(
          "/api/billing/support-tickets?severity=warning&format=operator-execution-status-overrides-brief-csv&work_item_status=ready&receipt_item_status=pending",
          "brief_status,source_receipt_items,override_items",
        ),
    },
    {
      name: "support billing key risk remediation next input content",
      run: () => expectText("/support", "Next input"),
    },
    {
      name: "support billing key risk remediation next input anchor",
      run: () => expectText("/support", "#automation_next_input"),
    },
    {
      name: "support billing key risk recent events content",
      run: () => expectText("/support", "Recent events"),
    },
    {
      name: "support billing key risk recent events apply audit link",
      run: () =>
        expectText(
          "/support",
          "/api/billing/key-risk-remediation/audit?limit=25&amp;offset=0&amp;key_risk=",
        ),
    },
    {
      name: "support billing key risk recent events manifest link",
      run: () =>
        expectText(
          "/support",
          "category=api_key_risk&amp;severity=warning&amp;support_action=",
        ),
    },
    {
      name: "support billing key risk recent events markdown manifest link",
      run: () => expectText("/support", "format=next-input-markdown"),
    },
    {
      name: "support billing key risk recent events csv manifest link",
      run: () => expectText("/support", "format=next-input-csv"),
    },
    {
      name: "support billing key risk recent events runbook link",
      run: () => expectText("/support", "format=runbook"),
    },
    {
      name: "support billing key risk recent events runtime manifest link",
      run: () => expectText("/support", "format=runtime-manifest"),
    },
    {
      name: "support billing key risk recent events work order link",
      run: () => expectText("/support", "format=work-order"),
    },
    {
      name: "support billing key risk recent events ticket link",
      run: () => expectText("/support", "format=ticket"),
    },
    {
      name: "support billing ledger receipt review content",
      run: () => expectText("/support", "Ledger receipt review"),
    },
    {
      name: "support billing export csv content",
      run: () => expectText("/support", "Billing CSV export"),
    },
    {
      name: "support billing investigation report content",
      run: () => expectText("/support", "Investigation report"),
    },
    {
      name: "support billing ledger csv content",
      run: () => expectText("/support", "Ledger CSV"),
    },
    {
      name: "data page",
      run: () => expectStatus("/data", 200),
    },
    {
      name: "data content",
      run: () => expectText("/data", "Control where model requests can go"),
    },
    {
      name: "sdk page",
      run: () => expectStatus("/sdk", 200),
    },
    {
      name: "sdk content",
      run: () =>
        expectText(
          "/sdk",
          "Use familiar SDKs before gateway-owned packages arrive",
        ),
    },
    {
      name: "playground page",
      run: () => expectStatus("/playground", 200),
    },
    {
      name: "login page",
      run: () => expectStatus("/login", 200),
    },
    {
      name: "docs page",
      run: () => expectStatus("/docs", 200),
    },
    {
      name: "api reference page",
      run: () => expectStatus("/api-reference", 200),
    },
    {
      name: "api reference preset rollback contract",
      run: () => expectText("/api-reference", "designatedVersionId"),
    },
    {
      name: "llms docs index",
      run: () => expectText("/llms.txt", "OpenRouter-style AI gateway"),
    },
    {
      name: "llms full docs index",
      run: () => expectText("/llms-full.txt", "Current Public API Surface"),
    },
    {
      name: "pricing page",
      run: () => expectStatus("/pricing", 200),
    },
    {
      name: "pricing comparison content",
      run: () =>
        expectText(
          "/pricing",
          "Pay-as-you-go",
        ),
    },
    {
      name: "rankings page",
      run: () => expectStatus("/rankings", 200),
    },
    {
      name: "apps page",
      run: () => expectStatus("/apps", 200),
    },
    {
      name: "status page",
      run: () => expectStatus("/status", 200),
    },
  ];

  checks.push({
    name: "public status feeds",
    run: async () => {
      const jsonResponse = await fetch(`${baseUrl}/api/status`);
      assert(jsonResponse.ok, `/api/status returned ${jsonResponse.status}`);
      assert(
        jsonResponse.headers.get("content-type")?.includes("application/json"),
        "/api/status did not return JSON",
      );
      assert(
        jsonResponse.headers.get("cache-control")?.includes("no-store"),
        "/api/status should disable shared caching for monitor freshness",
      );
      const jsonBody = (await jsonResponse.json()) as {
        incidents?: unknown;
        links?: { rss?: unknown; self?: unknown; status_page?: unknown };
        object?: unknown;
        providers?: unknown;
        summary?: { systemStatus?: unknown; totalProviders?: unknown };
      };

      // Status JSON is intended for external monitors. Assert the stable object
      // envelope and discoverable links rather than only checking a 200 page.
      assert(
        jsonBody.object === "status" &&
          Array.isArray(jsonBody.providers) &&
          Array.isArray(jsonBody.incidents) &&
          typeof jsonBody.summary?.systemStatus === "string" &&
          typeof jsonBody.summary.totalProviders === "number" &&
          typeof jsonBody.links?.self === "string" &&
          typeof jsonBody.links.rss === "string" &&
          typeof jsonBody.links.status_page === "string",
        "/api/status did not return the public status envelope",
      );

      const rssResponse = await fetch(`${baseUrl}/api/status/rss`);
      assert(rssResponse.ok, `/api/status/rss returned ${rssResponse.status}`);
      assert(
        rssResponse.headers
          .get("content-type")
          ?.includes("application/rss+xml"),
        "/api/status/rss did not return RSS",
      );
      assert(
        rssResponse.headers.get("link")?.includes("application/json"),
        "/api/status/rss did not advertise the JSON status alternate",
      );
      const rssBody = await rssResponse.text();
      assert(
        rssBody.includes('<rss version="2.0">') &&
          rssBody.includes("<title>WheelRouter Status</title>"),
        "/api/status/rss did not render a status RSS feed",
      );
    },
  });
  checks.push({
    name: "public datasets require auth",
    run: async () => {
      // Datasets are public-discovery exports, but not anonymous downloads.
      // Keep this boundary explicit because these endpoints are linked from
      // public pages and are easy to mistake for unauthenticated assets.
      await expectStatus("/datasets/rankings-daily", 401);
      await expectStatus("/datasets/providers-daily", 401);
      await expectStatus("/datasets/apps-daily", 401);
    },
  });

  checks.push({
    name: "openai-compatible public models",
    run: () => expectStatus("/v1/models", 200),
  });
  checks.push({
    name: "openrouter public models alias",
    run: () => expectStatus("/api/v1/models", 200),
  });
  checks.push({
    name: "root models JSON negotiation",
    run: async () => {
      const response = await fetch(`${baseUrl}/models?format=json`);
      assert(response.ok, `/models?format=json returned ${response.status}`);
      assert(
        response.headers.get("content-type")?.includes("application/json"),
        "/models?format=json did not return JSON",
      );
      const body = (await response.json()) as {
        data?: Array<{
          aliases?: Array<string>;
          id?: unknown;
          pricing?: { prompt?: unknown };
        }>;
      };

      // `/models` is both a browser page and an OpenRouter-compatible root API.
      // This assertion catches regressions where product-page routing swallows
      // explicit JSON clients such as SDK discovery, curl, and docs examples.
      assert(
        Array.isArray(body.data),
        "/models?format=json did not return data",
      );
      assert(
        typeof body.data[0]?.id === "string",
        "/models?format=json did not return model identifiers",
      );
      assert(
        typeof body.data[0]?.pricing?.prompt === "string",
        "/models?format=json did not return OpenRouter pricing fields",
      );
      assert(
        body.data.some(
          (model) =>
            model.aliases?.includes("~openai/gpt-latest"),
        ),
        "/models?format=json did not expose OpenRouter-style latest model aliases",
      );

      const acceptResponse = await fetch(`${baseUrl}/models`, {
        headers: {
          accept: "application/json",
        },
      });
      assert(
        acceptResponse.ok,
        `/models with Accept JSON returned ${acceptResponse.status}`,
      );
      assert(
        acceptResponse.headers
          .get("content-type")
          ?.includes("application/json"),
        "/models with Accept JSON did not return JSON",
      );
      const acceptBody = (await acceptResponse.json()) as {
        data?: Array<{ id?: unknown }>;
      };
      assert(
        typeof acceptBody.data?.[0]?.id === "string",
        "/models with Accept JSON did not return model identifiers",
      );
    },
  });
  checks.push({
    name: "root models RSS negotiation",
    run: async () => {
      const response = await fetch(
        `${baseUrl}/models?use_rss=true&use_rss_chat_links=true&q=gpt`,
      );
      assert(response.ok, `/models?use_rss=true returned ${response.status}`);
      assert(
        response.headers.get("content-type")?.includes("application/rss+xml"),
        "/models?use_rss=true did not return RSS",
      );
      const body = await response.text();

      // Root `/models` doubles as a product page and OpenRouter-compatible
      // model discovery API. RSS is an explicit API signal, so keep it routed
      // to the catalog feed rather than the browser page.
      assert(
        body.includes('<rss version="2.0">'),
        "/models?use_rss=true did not render RSS",
      );
      assert(
        body.includes("/chat?model=openai%2Fgpt"),
        "/models?use_rss_chat_links=true did not include chat links",
      );

      const acceptResponse = await fetch(`${baseUrl}/models?q=gpt`, {
        headers: {
          accept: "application/rss+xml",
        },
      });
      assert(
        acceptResponse.ok,
        `/models with Accept RSS returned ${acceptResponse.status}`,
      );
      assert(
        acceptResponse.headers
          .get("content-type")
          ?.includes("application/rss+xml"),
        "/models with Accept RSS did not return RSS",
      );
      assert(
        (await acceptResponse.text()).includes('<rss version="2.0">'),
        "/models with Accept RSS did not render RSS",
      );
    },
  });
  checks.push({
    name: "openrouter public model count",
    run: () => expectStatus("/api/v1/models/count", 200),
  });
  checks.push({
    name: "root model count alias",
    run: async () => {
      const response = await fetch(`${baseUrl}/models/count`);
      assert(response.ok, `/models/count returned ${response.status}`);
      const body = (await response.json()) as {
        data?: {
          aliases?: unknown;
          count?: unknown;
          providers?: unknown;
          total?: unknown;
        };
      };

      // OpenRouter exposes model count as a root API alias. Keep this covered
      // separately from `/api/v1/models/count` so route-table or page routing
      // changes cannot accidentally drop the upstream-compatible path.
      assert(
        typeof body.data?.count === "number" &&
          typeof body.data.total === "number" &&
          typeof body.data.aliases === "number" &&
          typeof body.data.providers === "number",
        "/models/count did not return stable model-count metadata",
      );
    },
  });
  checks.push({
    name: "user model catalog requires auth",
    run: () => expectStatus("/models/user", 401),
  });
  checks.push({
    name: "model catalog filter errors",
    run: async () => {
      // Model discovery is a public compatibility surface. Bad filter values
      // must return explicit OpenAI-style JSON errors instead of being ignored,
      // otherwise clients may render misleading model availability.
      await expectPublicOpenAIError(
        "/models/count?provider=unknown_provider",
        400,
        "invalid_provider",
      );
      await expectPublicOpenAIError(
        "/api/v1/models?supported_parameters=unknown_parameter",
        400,
        "invalid_supported_parameters",
      );
      await expectPublicOpenAIError(
        "/v1/models/count?output_modalities=unknown_modality",
        400,
        "invalid_output_modalities",
      );
    },
  });
  checks.push({
    name: "root providers JSON negotiation",
    run: async () => {
      const response = await fetch(`${baseUrl}/providers?format=json`);
      assert(response.ok, `/providers?format=json returned ${response.status}`);
      assert(
        response.headers.get("content-type")?.includes("application/json"),
        "/providers?format=json did not return JSON",
      );
      const body = (await response.json()) as {
        data?: Array<{
          may_train_on_data?: unknown;
          name?: unknown;
          slug?: unknown;
        }>;
      };

      // Keep provider discovery aligned with OpenRouter's root API shape while
      // allowing the same path to keep serving the public provider catalog page.
      assert(
        Array.isArray(body.data),
        "/providers?format=json did not return data",
      );
      assert(
        body.data.some((provider) => provider.slug === "openai"),
        "/providers?format=json did not include the OpenAI provider slug",
      );
      assert(
        typeof body.data[0]?.may_train_on_data === "boolean",
        "/providers?format=json did not return provider data-policy fields",
      );

      const acceptResponse = await fetch(`${baseUrl}/providers`, {
        headers: {
          accept: "application/json",
        },
      });
      assert(
        acceptResponse.ok,
        `/providers with Accept JSON returned ${acceptResponse.status}`,
      );
      assert(
        acceptResponse.headers
          .get("content-type")
          ?.includes("application/json"),
        "/providers with Accept JSON did not return JSON",
      );
      const acceptBody = (await acceptResponse.json()) as {
        data?: Array<{ slug?: unknown }>;
      };
      assert(
        acceptBody.data?.some((provider) => provider.slug === "openai") ===
          true,
        "/providers with Accept JSON did not include provider records",
      );
    },
  });
  checks.push({
    name: "openai-compatible public model count",
    run: () => expectStatus("/v1/models/count", 200),
  });
  checks.push({
    name: "text completions requires auth",
    run: () => expectStatus("/v1/completions", 401, undefined, "POST"),
  });
  checks.push({
    name: "openrouter text completions alias requires auth",
    run: () => expectStatus("/api/v1/completions", 401, undefined, "POST"),
  });
  checks.push({
    name: "chat completions aliases require auth",
    run: async () => {
      const body = {
        max_tokens: 8,
        messages: [{ role: "user", content: "smoke" }],
        model: chatModel,
      };

      // These are the highest-traffic OpenAI/OpenRouter-compatible request
      // paths. Assert all aliases reject unauthenticated JSON clients the same
      // way before request validation or upstream routing can run.
      await expectJsonStatus("/api/v1/chat/completions", 401, body);
      await expectJsonStatus("/v1/chat/completions", 401, body);
      await expectJsonStatus("/chat/completions", 401, body);
    },
  });
  checks.push({
    name: "responses aliases require auth",
    run: async () => {
      const body = {
        input: "smoke",
        max_output_tokens: 8,
        model: chatModel,
      };

      await expectJsonStatus("/api/v1/responses", 401, body);
      await expectJsonStatus("/v1/responses", 401, body);
      await expectJsonStatus("/responses", 401, body);
    },
  });
  checks.push({
    name: "embeddings aliases require auth",
    run: async () => {
      const body = {
        input: "smoke",
        model: "openai/text-embedding-3-small",
      };

      await expectJsonStatus("/api/v1/embeddings", 401, body);
      await expectJsonStatus("/v1/embeddings", 401, body);
      await expectJsonStatus("/embeddings", 401, body);
    },
  });
  checks.push({
    name: "messages root alias requires auth",
    run: () =>
      expectJsonStatus("/messages", 401, {
        max_tokens: 8,
        messages: [{ role: "user", content: "smoke" }],
        model: chatModel,
      }),
  });
  checks.push({
    name: "preview generation APIs require auth",
    run: async () => {
      // Rerank, audio, and video are published compatibility surfaces while
      // production adapters are still certification-gated. Keep auth checks in
      // smoke so placeholder implementations cannot accidentally become public
      // unauthenticated compute paths.
      await expectJsonStatus("/rerank", 401, {
        documents: ["first document", "second document"],
        model: "cohere/rerank-v3.5",
        query: "smoke",
        top_n: 1,
      });
      await expectJsonStatus("/audio/speech", 401, {
        input: "smoke",
        model: "openai/tts-1",
        voice: "alloy",
      });
      await expectJsonStatus("/audio/transcriptions", 401, {
        input_audio: {
          data: "c21va2U=",
          format: "mp3",
        },
        model: "openai/whisper-1",
      });
      await expectJsonStatus("/videos", 401, {
        model: "google/veo-2",
        prompt: "smoke",
      });
      await expectStatus("/videos/job_smoke", 401);
      await expectStatus("/videos/job_smoke/content?index=0", 401);
    },
  });
  checks.push({
    name: "video model registry is public and empty until configured",
    run: async () => {
      const response = await fetch(`${baseUrl}/videos/models`);
      assert(response.ok, `/videos/models returned ${response.status}`);
      const body = (await response.json()) as { data?: unknown };

      // OpenRouter's video registry endpoint is intentionally public. Until
      // certified video providers are configured, expose the official empty
      // registry envelope instead of a 404, HTML page, or ad-hoc placeholder.
      assert(
        Array.isArray(body.data),
        "/videos/models did not return data array",
      );
      assert(
        body.data.length === 0,
        "/videos/models should be empty before video providers are configured",
      );
    },
  });
  checks.push({
    name: "model endpoints catalog",
    run: async () => {
      for (const path of [
        "/api/v1/models/openai/gpt-4.1-mini/endpoints",
        "/models/openai/gpt-4.1-mini/endpoints",
      ]) {
        const response = await fetch(`${baseUrl}${path}`);
        assert(response.ok, `${path} returned ${response.status}`);
        const body = (await response.json()) as {
          data?:
            | Array<{ context_length?: number; provider_name?: string }>
            | {
                endpoints?: Array<{
                  context_length?: number;
                  provider_name?: string;
                }>;
                summary?: { total_endpoints?: unknown };
              };
        };
        const endpoints = Array.isArray(body.data)
          ? body.data
          : body.data?.endpoints;
        assert(Array.isArray(endpoints), `${path} did not return a list`);
        assert(
          endpoints[0]?.provider_name === "OpenAI",
          `${path} provider mismatch`,
        );
        assert(
          typeof endpoints[0]?.context_length === "number",
          `${path} context length missing`,
        );
        assert(
          Array.isArray(body.data) ||
            typeof body.data?.summary?.total_endpoints === "number",
          `${path} did not return endpoint summary metadata`,
        );
      }
    },
  });
  checks.push({
    name: "api key introspection requires auth",
    run: async () => {
      // `/key` is the OpenRouter root alias for API-key introspection. Keep it
      // in the same smoke check as `/api/v1/key` so auth semantics cannot drift
      // between canonical and upstream-compatible paths.
      await expectStatus("/api/v1/key", 401);
      await expectStatus("/key", 401);
    },
  });
  checks.push({
    name: "api key management requires auth",
    run: async () => {
      await expectStatus("/api/v1/keys", 401);
      await expectStatus("/api/v1/keys?status=active&limit=1&offset=0", 401);
      await expectStatus("/v1/keys?status=disabled&limit=1&offset=0", 401);
      await expectStatus("/keys", 401);
      await expectStatus("/keys?status=expired&limit=1&offset=0", 401);
    },
  });
  checks.push({
    name: "api key detail requires auth",
    run: async () => {
      await expectStatus("/api/v1/keys/key_demo", 401);
      await expectStatus("/keys/key_demo", 401);
    },
  });
  checks.push({
    name: "api key path revoke requires auth",
    run: async () => {
      await expectStatus("/api/v1/keys/key_demo", 401, undefined, "DELETE");
      await expectStatus("/keys/key_demo", 401, undefined, "DELETE");
    },
  });
  checks.push({
    name: "api key path update requires auth",
    run: async () => {
      const updateBody = {
        include_byok_in_limit: true,
        limit: 10,
      };

      await expectJsonStatus("/api/v1/keys/key_demo", 401, updateBody, "PATCH");
      await expectJsonStatus("/keys/key_demo", 401, updateBody, "PATCH");
    },
  });
  checks.push({
    name: "api key auth code requires session",
    run: async () => {
      const codeBody = {
        name: "Smoke connected app key",
      };

      await expectJsonStatus("/api/v1/auth/keys/code", 401, codeBody);
      await expectJsonStatus("/auth/keys/code", 401, codeBody);
    },
  });
  checks.push({
    name: "api key auth code exchange validates code",
    run: async () => {
      const exchangeBody = {
        code: "agw_code_demo",
      };

      await expectJsonStatus("/api/v1/auth/keys", [404, 503], exchangeBody);
      await expectJsonStatus("/auth/keys", [404, 503], exchangeBody);
    },
  });
  checks.push({
    name: "api key audit requires auth",
    run: async () => {
      await expectStatus("/api/v1/keys?audit=1", 401);
      await expectStatus("/keys?audit=1", 401);
    },
  });
  checks.push({
    name: "activity summary requires auth",
    run: () => expectStatus("/api/v1/activity", 401),
  });
  checks.push({
    name: "cache analytics requires auth",
    run: () => expectStatus("/api/v1/cache/analytics", 401),
  });
  checks.push({
    name: "zdr endpoints requires auth",
    run: async () => {
      // ZDR endpoint discovery is exposed through OpenRouter-compatible root
      // aliases. Keep all unauthenticated variants aligned so clients cannot
      // accidentally discover privacy-sensitive routing state without a key.
      await expectStatus("/api/v1/endpoints/zdr", 401);
      await expectStatus("/v1/endpoints/zdr", 401);
      await expectStatus("/endpoints/zdr", 401);
    },
  });
  checks.push({
    name: "generation lookup requires auth",
    run: () => expectStatus("/api/v1/generation?id=usage_demo", 401),
  });
  checks.push({
    name: "generation aliases require auth",
    run: async () => {
      await expectStatus("/v1/generation?id=usage_demo", 401);
      await expectStatus("/generation?id=usage_demo", 401);
    },
  });
  checks.push({
    name: "generation content requires auth",
    run: () => expectStatus("/generation/content?id=usage_demo", 401),
  });
  checks.push({
    name: "credits summary requires auth",
    run: async () => {
      await expectStatus("/api/v1/credits", 401);
      await expectStatus("/v1/credits", 401);
      await expectStatus("/credits", 401);
    },
  });
  checks.push({
    name: "coinbase credits endpoint is deprecated",
    run: () => expectStatus("/credits/coinbase", 410, undefined, "POST"),
  });
  checks.push({
    name: "billing status requires session",
    run: () => expectStatus("/api/billing/status", 401),
  });
  checks.push({
    name: "billing export requires session",
    run: () => expectStatus("/api/billing/export", 401),
  });
  checks.push({
    name: "billing JSON export requires session",
    run: () => expectStatus("/api/billing/export?format=json", 401),
  });
  checks.push({
    name: "billing ledger requires session",
    run: () =>
      expectStatus("/api/billing/ledger?type=topup&limit=10&offset=0", 401),
  });
  checks.push({
    name: "billing guardrails requires session",
    run: () => expectStatus("/api/billing/guardrails", 401),
  });
  checks.push({
    name: "billing key risk guardrails requires session",
    run: () =>
      expectStatus(
        "/api/billing/guardrails?key_risk=missing_monthly_budget&support_action=review_budget",
        401,
      ),
  });
  checks.push({
    name: "billing key risk remediation requires session",
    run: () => expectJsonStatus("/api/billing/key-risk-remediation", 401, {}),
  });
  checks.push({
    name: "billing alerts requires session",
    run: () =>
      expectStatus(
        "/api/billing/alerts?severity=warning&code=all&api_key_id=all&follow_up=true&limit=10&offset=0",
        401,
      ),
  });
  checks.push({
    name: "billing investigation requires session",
    run: () => expectStatus("/api/billing/investigation", 401),
  });
  checks.push({
    name: "billing receipts requires session",
    run: () => expectStatus("/api/billing/receipts?limit=10&offset=0", 401),
  });
  checks.push({
    name: "billing checkout requires session",
    run: () =>
      expectJsonStatus("/api/billing/checkout", 401, { amountUsd: 10 }),
  });
  checks.push({
    name: "billing settings requires session",
    run: () =>
      expectJsonStatus(
        "/api/billing/settings",
        401,
        {
          autoTopUpEnabled: false,
          lowBalanceAlertUsd: 5,
        },
        "PATCH",
      ),
  });
  checks.push({
    name: "billing settings read requires session",
    run: () => expectStatus("/api/billing/settings", 401),
  });
  checks.push({
    name: "preset chat creation requires auth",
    run: () =>
      expectJsonStatus("/presets/smoke-chat/chat/completions", 401, {
        messages: [{ role: "user", content: "smoke" }],
        model: chatModel,
      }),
  });
  checks.push({
    name: "preset messages creation requires auth",
    run: () =>
      expectJsonStatus("/presets/smoke-messages/messages", 401, {
        max_tokens: 16,
        messages: [{ role: "user", content: "smoke" }],
        model: chatModel,
      }),
  });
  checks.push({
    name: "preset responses creation requires auth",
    run: () =>
      expectJsonStatus("/presets/smoke-responses/responses", 401, {
        input: "smoke",
        instructions: "Reply tersely.",
        model: chatModel,
      }),
  });

  if (shouldSmokeAuthenticatedDashboard) {
    checks.push({
      name: "authenticated dashboard renders",
      run: () =>
        smokeAuthenticatedDashboard({
          authEmail,
          authPassword,
          authStorageStatePath,
          chatModel,
        }),
    });
  }

  if (apiKey) {
    checks.push({
      name: "openai-compatible models",
      run: async () => {
        const response = await fetch(`${baseUrl}/v1/models`, {
          headers: {
            authorization: `Bearer ${apiKey}`,
          },
        });
        assert(response.ok, `/v1/models returned ${response.status}`);
        const body = (await response.json()) as {
          data?: Array<{ id: string }>;
        };
        assert(
          Array.isArray(body.data),
          "/v1/models did not return a model list",
        );
        assert(body.data.length > 0, "/v1/models returned no models");
      },
    });
    checks.push({
      name: "openrouter models alias",
      run: async () => {
        const response = await fetch(`${baseUrl}/api/v1/models`, {
          headers: {
            authorization: `Bearer ${apiKey}`,
          },
        });
        assert(response.ok, `/api/v1/models returned ${response.status}`);
        const body = (await response.json()) as {
          data?: Array<{
            architecture?: { output_modalities?: Array<string> };
            id: string;
            name?: string;
            pricing?: { completion?: string; prompt?: string };
          }>;
        };
        assert(
          Array.isArray(body.data),
          "/api/v1/models did not return a model list",
        );
        assert(body.data.length > 0, "/api/v1/models returned no models");
        assert(
          typeof body.data[0]?.name === "string",
          "/api/v1/models did not return OpenRouter-style model names",
        );
        assert(
          Array.isArray(body.data[0]?.architecture?.output_modalities),
          "/api/v1/models did not return model architecture metadata",
        );
        assert(
          typeof body.data[0]?.pricing?.prompt === "string" &&
            typeof body.data[0]?.pricing?.completion === "string",
          "/api/v1/models did not return OpenRouter-style per-token pricing",
        );
      },
    });
    checks.push({
      name: "openrouter model count",
      run: async () => {
        const response = await fetch(`${baseUrl}/api/v1/models/count`, {
          headers: {
            authorization: `Bearer ${apiKey}`,
          },
        });
        assert(response.ok, `/api/v1/models/count returned ${response.status}`);
        const body = (await response.json()) as {
          data?: {
            aliases?: number;
            count?: number;
            providers?: number;
            total?: number;
          };
        };
        assert(
          typeof body.data?.count === "number" && body.data.count > 0,
          "/api/v1/models/count did not return a positive model count",
        );
        assert(
          typeof body.data?.total === "number" &&
            body.data.total >= body.data.count,
          "/api/v1/models/count did not return total catalog size",
        );
        assert(
          typeof body.data?.providers === "number" && body.data.providers > 0,
          "/api/v1/models/count did not return provider coverage",
        );
        assert(
          typeof body.data?.aliases === "number",
          "/api/v1/models/count did not return alias coverage",
        );
      },
    });
    checks.push({
      name: "openrouter model count output modality filter",
      run: async () => {
        const response = await fetch(
          `${baseUrl}/api/v1/models/count?output_modalities=image`,
          {
            headers: {
              authorization: `Bearer ${apiKey}`,
            },
          },
        );
        assert(
          response.ok,
          `/api/v1/models/count?output_modalities=image returned ${response.status}`,
        );
        const body = (await response.json()) as { data?: { count?: number } };
        assert(
          body.data?.count === 0,
          "/api/v1/models/count did not apply output_modalities filtering",
        );
      },
    });
    checks.push({
      name: "api key introspection",
      run: async () => {
        const response = await fetch(`${baseUrl}/api/v1/key`, {
          headers: {
            authorization: `Bearer ${apiKey}`,
          },
        });
        assert(response.ok, `/api/v1/key returned ${response.status}`);
        const body = (await response.json()) as {
          byok_usage?: number;
          byok_usage_daily?: number;
          byok_usage_monthly?: number;
          byok_usage_weekly?: number;
          credits?: { balance_micro_usd?: number };
          data?: {
            include_byok_in_limit?: boolean;
            label?: string;
            limit?: number | null;
            limit_exhausted?: boolean;
            limit_micro_usd?: number | null;
            limit_remaining?: number | null;
            limit_remaining_micro_usd?: number | null;
            limit_reset?: string | null;
            usage_daily?: number;
            usage_monthly?: number;
            usage_weekly?: number;
          };
          disabled?: boolean;
          expires_at?: string | null;
          id?: string;
          include_byok_in_limit?: boolean;
          limit?: number | null;
          limit_exhausted?: boolean;
          limit_micro_usd?: number | null;
          limit_remaining?: number | null;
          limit_remaining_micro_usd?: number | null;
          limit_reset?: string | null;
          can_manage_keys?: boolean;
          object?: string;
          quota?: { daily_request_limit?: number };
          rate_limit?: { requests_per_minute?: number };
          usage?: { monthly?: { requests?: number } };
          usage_breakdown?: { top_models?: Array<unknown> };
        };
        assert(
          body.object === "key",
          "/api/v1/key did not return a key object",
        );
        assert(
          typeof body.id === "string",
          "/api/v1/key did not return a key id",
        );
        assert(
          typeof body.can_manage_keys === "boolean",
          "/api/v1/key did not return management permission data",
        );
        assert(
          typeof body.rate_limit?.requests_per_minute === "number",
          "/api/v1/key did not return rate limit data",
        );
        assert(
          typeof body.quota?.daily_request_limit === "number",
          "/api/v1/key did not return quota data",
        );
        assert(
          typeof body.credits?.balance_micro_usd === "number",
          "/api/v1/key did not return credit data",
        );
        assert(
          typeof body.usage?.monthly?.requests === "number",
          "/api/v1/key did not return usage window data",
        );
        assert(
          Array.isArray(body.usage_breakdown?.top_models),
          "/api/v1/key did not return usage breakdown data",
        );
        assert(
          typeof body.data?.label === "string",
          "/api/v1/key did not return OpenRouter-compatible key label data",
        );
        assert(
          typeof body.data?.usage_daily === "number" &&
            typeof body.data?.usage_weekly === "number" &&
            typeof body.data?.usage_monthly === "number",
          "/api/v1/key did not return OpenRouter-compatible usage windows",
        );
        assert(
          body.data?.limit_remaining === null ||
            typeof body.data?.limit_remaining === "number",
          "/api/v1/key did not return OpenRouter-compatible remaining limit data",
        );
        assert(
          (body.data?.limit_micro_usd === null ||
            typeof body.data?.limit_micro_usd === "number") &&
            (body.data?.limit_remaining_micro_usd === null ||
              typeof body.data?.limit_remaining_micro_usd === "number") &&
            typeof body.data?.limit_exhausted === "boolean",
          "/api/v1/key did not return precise budget exhaustion data",
        );
        assert(
          typeof body.data?.include_byok_in_limit === "boolean",
          "/api/v1/key did not return OpenRouter-compatible BYOK limit data",
        );
        assert(
          typeof body.disabled === "boolean" &&
            (body.expires_at === null || typeof body.expires_at === "string"),
          "/api/v1/key did not return top-level lifecycle aliases",
        );
        assert(
          (body.limit === null || typeof body.limit === "number") &&
            (body.limit_micro_usd === null ||
              typeof body.limit_micro_usd === "number") &&
            (body.limit_remaining === null ||
              typeof body.limit_remaining === "number") &&
            (body.limit_remaining_micro_usd === null ||
              typeof body.limit_remaining_micro_usd === "number") &&
            typeof body.limit_exhausted === "boolean" &&
            (body.limit_reset === null || typeof body.limit_reset === "string"),
          "/api/v1/key did not return top-level OpenRouter limit aliases",
        );
        assert(
          typeof body.include_byok_in_limit === "boolean" &&
            typeof body.byok_usage === "number" &&
            typeof body.byok_usage_daily === "number" &&
            typeof body.byok_usage_weekly === "number" &&
            typeof body.byok_usage_monthly === "number",
          "/api/v1/key did not return top-level BYOK usage aliases",
        );
      },
    });
    checks.push({
      name: "openrouter preset creation endpoints respect management permission",
      run: () => smokePresetCreationEndpoints(apiKey, chatModel),
    });
    checks.push({
      name: "openrouter BYOK management lifecycle",
      run: () => smokeByokManagementApi(apiKey),
    });
    checks.push({
      name: "credits summary permission",
      run: async () => {
        const response = await fetch(`${baseUrl}/api/v1/credits`, {
          headers: {
            authorization: `Bearer ${apiKey}`,
          },
        });

        if (response.status === 403) {
          const body = (await response.json()) as {
            error?: { code?: string };
          };
          assert(
            body.error?.code === "management_permission_required",
            "/api/v1/credits did not return the expected management permission error",
          );
          return;
        }

        assert(response.ok, `/api/v1/credits returned ${response.status}`);
        const body = (await response.json()) as {
          data?: {
            auto_top_up_enabled?: boolean;
            balance_micro_usd?: number;
            is_low_balance?: boolean;
            low_balance_alert_micro_usd?: number;
            total_credits?: number;
            total_usage?: number;
          };
        };
        assert(
          typeof body.data?.total_credits === "number",
          "/api/v1/credits did not return total credits",
        );
        assert(
          typeof body.data?.total_usage === "number",
          "/api/v1/credits did not return total usage",
        );
        assert(
          typeof body.data?.balance_micro_usd === "number",
          "/api/v1/credits did not return wallet precision data",
        );
        assert(
          typeof body.data?.is_low_balance === "boolean" &&
            typeof body.data?.low_balance_alert_micro_usd === "number" &&
            typeof body.data?.auto_top_up_enabled === "boolean",
          "/api/v1/credits did not return wallet guardrail data",
        );
      },
    });
  }

  if (apiKey && realChat) {
    checks.push({
      name: "real chat completion",
      run: async () => {
        const response = await fetch(`${baseUrl}/v1/chat/completions`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${apiKey}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model: chatModel,
            messages: [
              { role: "user", content: "Say hi in one short sentence." },
            ],
            max_tokens: 40,
          }),
        });
        if (!response.ok) {
          throw new Error(await readOpenAICompatibleError(response));
        }
      },
    });
  }

  const results: Array<SmokeCheckResult> = [];
  for (const check of checks) {
    const result = await runSmokeCheck(check);
    results.push(result);

    if (shouldLogProgress) {
      logSmokeResult(result);
    }
  }

  if (!shouldLogProgress) {
    for (const result of results) {
      logSmokeResult(result);
    }
  }

  if (results.some((result) => !result.ok)) {
    process.exit(1);
  }
}

type SmokeCheck = {
  name: string;
  run: () => Promise<void>;
};

type SmokeCheckResult =
  | {
      ms: number;
      name: string;
      ok: true;
    }
  | {
      error: string;
      ms: number;
      name: string;
      ok: false;
    };

async function runSmokeCheck(check: SmokeCheck): Promise<SmokeCheckResult> {
  const startedAt = Date.now();
  try {
    await withSmokeCheckTimeout(check);
    return { name: check.name, ok: true, ms: Date.now() - startedAt };
  } catch (error) {
    return {
      name: check.name,
      ok: false,
      ms: Date.now() - startedAt,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function withSmokeCheckTimeout(check: SmokeCheck) {
  if (smokeCheckTimeoutMs <= 0) {
    await check.run();
    return;
  }

  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      check.run(),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => {
          reject(
            new Error(
              `${check.name} timed out after ${smokeCheckTimeoutMs}ms. Set SMOKE_CHECK_TIMEOUT_MS=0 to disable per-check smoke timeouts.`,
            ),
          );
        }, smokeCheckTimeoutMs);
      }),
    ]);
  } finally {
    if (timeout) {
      clearTimeout(timeout);
    }
  }
}

function logSmokeResult(result: SmokeCheckResult) {
  const marker = result.ok ? "PASS" : "FAIL";
  console.log(`${marker} ${result.name} ${result.ms}ms`);
  if (!result.ok) {
    console.log(`  ${result.error}`);
  }
}

function readOptionalSafeInteger(raw: string | undefined, fallback: number) {
  if (!raw) {
    return fallback;
  }

  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= 0 ? value : fallback;
}

async function expectPublicOpenAIError(
  path: string,
  status: number,
  code: string,
) {
  const response = await fetch(`${baseUrl}${path}`);
  assert(response.status === status, `${path} returned ${response.status}`);
  assert(
    response.headers.get("content-type")?.includes("application/json"),
    `${path} did not return JSON`,
  );
  const body = (await response.json()) as { error?: { code?: string } };
  assert(
    body.error?.code === code,
    `${path} returned error code ${body.error?.code ?? "missing"}, expected ${code}`,
  );
}

async function expectOperatorExecutionReceiptFilter(
  receiptItemStatus: "completed" | "pending",
  expectedFilteredItems: number,
) {
  const path = `/api/billing/support-tickets?severity=warning&format=operator-execution-receipt&work_item_status=ready&receipt_item_status=${receiptItemStatus}`;
  const response = await fetch(`${baseUrl}${path}`);
  if (response.status === 401) {
    const body = await response.text();
    assert(
      body.includes("Unauthorized"),
      `${path} returned 401 without an Unauthorized body`,
    );
    return;
  }

  assert(response.status === 200, `${path} returned ${response.status}`);
  assert(
    response.headers
      .get("content-type")
      ?.includes("application/vnd.ai-gateway.operator-execution-receipt+json"),
    `${path} did not return the operator execution receipt media type`,
  );

  const body = (await response.json()) as {
    filters?: { receipt_item_status?: string };
    next_heartbeat_input?: { priority_queue?: Array<string> };
    receipt_items?: Array<{ receipt_status?: string }>;
    summary?: {
      filter_receipt_item_status?: string;
      filtered_items?: number;
      pending_items?: number;
      source_receipt_items?: number;
    };
  };

  assert(
    body.filters?.receipt_item_status === receiptItemStatus,
    `${path} returned receipt_item_status ${body.filters?.receipt_item_status ?? "missing"}`,
  );
  assert(
    body.summary?.filter_receipt_item_status === receiptItemStatus,
    `${path} returned summary filter ${body.summary?.filter_receipt_item_status ?? "missing"}`,
  );
  assert(
    body.summary?.source_receipt_items === 50,
    `${path} returned source_receipt_items ${body.summary?.source_receipt_items ?? "missing"}`,
  );
  assert(
    body.summary?.filtered_items === expectedFilteredItems,
    `${path} returned filtered_items ${body.summary?.filtered_items ?? "missing"}`,
  );
  assert(
    body.receipt_items?.length === expectedFilteredItems,
    `${path} returned ${body.receipt_items?.length ?? "missing"} receipt_items`,
  );
  assert(
    body.next_heartbeat_input?.priority_queue?.includes(
      `receipt_item_status:${receiptItemStatus}`,
    ),
    `${path} did not expose receipt_item_status in next_heartbeat_input.priority_queue`,
  );
  assert(
    body.receipt_items?.every(
      (item) => item.receipt_status === receiptItemStatus,
    ) ?? false,
    `${path} returned a receipt item outside the requested status`,
  );
}

async function expectOperatorExecutionStatusOverridesFilter(
  receiptItemStatus: "completed" | "pending",
  expectedFilteredItems: number,
) {
  const path = `/api/billing/support-tickets?severity=warning&format=operator-execution-status-overrides&work_item_status=ready&receipt_item_status=${receiptItemStatus}`;
  const response = await fetch(`${baseUrl}${path}`);
  if (response.status === 401) {
    const body = await response.text();
    assert(
      body.includes("Unauthorized"),
      `${path} returned 401 without an Unauthorized body`,
    );
    return;
  }

  assert(response.status === 200, `${path} returned ${response.status}`);
  assert(
    response.headers
      .get("content-type")
      ?.includes(
        "application/vnd.ai-gateway.operator-execution-status-overrides+json",
      ),
    `${path} did not return the operator execution status overrides media type`,
  );

  const body = (await response.json()) as {
    artifact_paths?: { local_json?: string };
    filters?: { receipt_item_status?: string };
    next_heartbeat_input?: { priority_queue?: Array<string> };
    override_items?: Array<{ override_status?: string; update_command?: string }>;
    summary?: {
      filter_receipt_item_status?: string;
      override_items?: number;
      pending_items?: number;
      source_receipt_items?: number;
    };
  };

  assert(
    body.filters?.receipt_item_status === receiptItemStatus,
    `${path} returned receipt_item_status ${body.filters?.receipt_item_status ?? "missing"}`,
  );
  assert(
    body.artifact_paths?.local_json?.includes(
      "openrouter-operator-execution-status-overrides.json",
    ) ?? false,
    `${path} did not expose the local status override artifact path`,
  );
  assert(
    body.summary?.filter_receipt_item_status === receiptItemStatus,
    `${path} returned summary filter ${body.summary?.filter_receipt_item_status ?? "missing"}`,
  );
  assert(
    body.summary?.source_receipt_items === 50,
    `${path} returned source_receipt_items ${body.summary?.source_receipt_items ?? "missing"}`,
  );
  assert(
    body.summary?.override_items === expectedFilteredItems,
    `${path} returned override_items ${body.summary?.override_items ?? "missing"}`,
  );
  assert(
    body.override_items?.length === expectedFilteredItems,
    `${path} returned ${body.override_items?.length ?? "missing"} override_items`,
  );
  assert(
    body.override_items?.every((item) => item.update_command) ?? false,
    `${path} returned an override item without update_command`,
  );
  assert(
    body.next_heartbeat_input?.priority_queue?.includes(
      `pending_items:${body.summary?.pending_items ?? "missing"}`,
    ),
    `${path} did not expose pending_items in next_heartbeat_input.priority_queue`,
  );
}

async function expectOperatorExecutionStatusOverridesReport() {
  const path =
    "/api/billing/support-tickets?severity=warning&format=operator-execution-status-overrides-report&work_item_status=ready&receipt_item_status=pending";
  const response = await fetch(`${baseUrl}${path}`);
  if (response.status === 401) {
    const body = await response.text();
    assert(
      body.includes("Unauthorized"),
      `${path} returned 401 without an Unauthorized body`,
    );
    return;
  }

  assert(response.status === 200, `${path} returned ${response.status}`);
  assert(
    response.headers
      .get("content-type")
      ?.includes(
        "application/vnd.ai-gateway.operator-execution-status-overrides-report+json",
      ),
    `${path} did not return the operator execution status overrides report media type`,
  );

  const body = (await response.json()) as {
    acceptance_checks?: Array<{ status?: string }>;
    report_status?: string;
    status_coverage?: Array<{ status?: string }>;
    summary?: { failed_checks?: number; override_items?: number };
  };

  assert(body.report_status === "passed", `${path} did not pass`);
  assert(
    body.summary?.override_items === 30,
    `${path} returned override_items ${body.summary?.override_items ?? "missing"}`,
  );
  assert(
    body.summary?.failed_checks === 0,
    `${path} returned failed_checks ${body.summary?.failed_checks ?? "missing"}`,
  );
  assert(
    body.acceptance_checks?.every((check) => check.status === "passed") ??
      false,
    `${path} returned a failing acceptance check`,
  );
  assert(
    body.status_coverage?.some((item) => item.status === "pending") ?? false,
    `${path} did not expose pending status coverage`,
  );
}

async function expectOperatorExecutionStatusOverridesBrief() {
  const path =
    "/api/billing/support-tickets?severity=warning&format=operator-execution-status-overrides-brief&work_item_status=ready&receipt_item_status=pending";
  const response = await fetch(`${baseUrl}${path}`);
  if (response.status === 401) {
    const body = await response.text();
    assert(
      body.includes("Unauthorized"),
      `${path} returned 401 without an Unauthorized body`,
    );
    return;
  }

  assert(response.status === 200, `${path} returned ${response.status}`);
  assert(
    response.headers
      .get("content-type")
      ?.includes(
        "application/vnd.ai-gateway.operator-execution-status-overrides-brief+json",
      ),
    `${path} did not return the operator execution status overrides brief media type`,
  );

  const body = (await response.json()) as {
    brief_status?: string;
    next_actions?: Array<{ update_command?: string; support_action?: string }>;
    next_heartbeat_input?: { next_api?: string; priority_queue?: Array<string> };
    summary?: { next_action_items?: number; override_items?: number };
    support_ticket?: { recommended_action?: string; evidence_hrefs?: string[] };
  };

  assert(
    body.brief_status === "ready_to_update",
    `${path} returned brief_status ${body.brief_status ?? "missing"}`,
  );
  assert(
    body.summary?.override_items === 30,
    `${path} returned override_items ${body.summary?.override_items ?? "missing"}`,
  );
  assert(
    body.summary?.next_action_items === 30,
    `${path} returned next_action_items ${body.summary?.next_action_items ?? "missing"}`,
  );
  assert(
    body.next_actions?.every((item) => item.update_command) ?? false,
    `${path} returned a next action without update_command`,
  );
  assert(
    body.next_actions?.some(
      (item) => item.support_action === "update_execution_status",
    ) ?? false,
    `${path} did not expose update_execution_status support actions`,
  );
  assert(
    body.support_ticket?.recommended_action?.includes("Update pending") ??
      false,
    `${path} did not expose a support ticket recommended action`,
  );
  assert(
    body.support_ticket?.evidence_hrefs?.some((href) =>
      href.includes("operator-execution-status-overrides-report"),
    ) ?? false,
    `${path} did not expose status override report evidence hrefs`,
  );
  assert(
    body.next_heartbeat_input?.next_api?.includes(
      "operator-execution-status-overrides-brief",
    ) ?? false,
    `${path} did not set the brief as next heartbeat API`,
  );
  assert(
    body.next_heartbeat_input?.priority_queue?.some((item) =>
      item.startsWith("brief_status:"),
    ) ?? false,
    `${path} did not expose brief_status in next heartbeat priority queue`,
  );
}

async function expectOperatorExecutionReceiptTextFilter(
  path: string,
  expectedText: string,
) {
  const response = await fetch(`${baseUrl}${path}`);
  if (response.status === 401) {
    const body = await response.text();
    assert(
      body.includes("Unauthorized"),
      `${path} returned 401 without an Unauthorized body`,
    );
    return;
  }

  assert(response.status === 200, `${path} returned ${response.status}`);
  const body = await response.text();
  assert(
    body.includes(expectedText),
    `${path} did not include expected text: ${expectedText}`,
  );
}

async function expectOperatorExecutionReceiptFilterError() {
  const path =
    "/api/billing/support-tickets?severity=warning&format=operator-execution-receipt&work_item_status=ready&receipt_item_status=bogus";
  const response = await fetch(`${baseUrl}${path}`);
  assert(response.status === 400, `${path} returned ${response.status}`);
  const body = (await response.json()) as { error?: { code?: string } };
  assert(
    body.error?.code === "invalid_billing_support_tickets_receipt_item_status",
    `${path} returned error code ${body.error?.code ?? "missing"}`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
