import {
  isMultiModelServerToolReady,
  readMultiModelServerToolConfiguration,
} from "#/lib/ai/multi-model-server-tools.server";

export const CHAT_SERVER_TOOL_IDS = [
  "openrouter:web_search", "openrouter:web_fetch", "openrouter:image_generation",
  "openrouter:datetime", "openrouter:fusion", "openrouter:advisor",
  "openrouter:subagent", "openrouter:shell",
] as const;

export type ChatServerToolId = (typeof CHAT_SERVER_TOOL_IDS)[number];
export type ChatServerToolCapability = {
  id: ChatServerToolId;
  status: "available" | "unavailable";
  execution_mode: "pre_dispatch_context" | null;
  supports_streaming: boolean;
  unavailable_reason: string | null;
};
type WebSearchResult = { title: string; url: string; snippet: string };
export type ChatServerToolExecution =
  | { id: "openrouter:datetime"; executed_at: string; output: { iso_8601: string; timezone: "UTC"; unix_seconds: number; utc_date: string; utc_time: string } }
  | { id: "openrouter:web_search"; executed_at: string; output: { query: string; results: WebSearchResult[] } }
  | { id: "openrouter:web_fetch"; executed_at: string; output: { content: string; content_type: string; url: string } };
export type PreparedChatServerTools = { body: Record<string, unknown>; executions: ChatServerToolExecution[] };
export type ChatServerToolCapabilitiesResponse = ReturnType<typeof listChatServerToolCapabilities>;

type ServerToolEnvironment = Partial<
  Pick<
    NodeJS.ProcessEnv,
    "WHEELROUTER_WEB_SEARCH_ENDPOINT" | "WHEELROUTER_WEB_SEARCH_API_KEY"
  >
> & Readonly<Record<string, string | undefined>>;
type ServerToolDependencies = {
  env?: ServerToolEnvironment;
  fetch?: typeof globalThis.fetch;
  now?: () => Date;
  resolveHost?: (hostname: string) => Promise<string[]>;
};

const MAX_FETCH_BYTES = 256 * 1024;
const MAX_REDIRECTS = 3;
const MAX_SEARCH_RESULTS = 5;
const REQUEST_TIMEOUT_MS = 8_000;

export class ChatServerToolExecutionError extends Error {
  readonly code: string;
  readonly status = 400;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = "ChatServerToolExecutionError";
  }
}

export function listChatServerToolCapabilities(env: ServerToolEnvironment = process.env) {
  const multiModel = readMultiModelServerToolConfiguration(env);
  const data: ChatServerToolCapability[] = [
    readSearchEndpoint(env) ? available("openrouter:web_search") : unavailable("openrouter:web_search", "search_provider_not_configured"),
    available("openrouter:web_fetch"),
    unavailable("openrouter:image_generation", "image_generation_adapter_not_certified"),
    available("openrouter:datetime"),
    isMultiModelServerToolReady("openrouter:fusion", multiModel)
      ? available("openrouter:fusion")
      : unavailable("openrouter:fusion", "fusion_models_not_configured"),
    isMultiModelServerToolReady("openrouter:advisor", multiModel)
      ? available("openrouter:advisor")
      : unavailable("openrouter:advisor", "advisor_model_not_configured"),
    isMultiModelServerToolReady("openrouter:subagent", multiModel)
      ? available("openrouter:subagent")
      : unavailable("openrouter:subagent", "subagent_model_not_configured"),
    unavailable("openrouter:shell", "sandbox_runtime_not_implemented"),
  ];
  return { data: data.map((capability) => ({ ...capability })), object: "chat.server_tool_capability_list" as const };
}

export function isExecutableChatServerTool(input: unknown, env: ServerToolEnvironment = process.env) {
  return input === "openrouter:datetime" || input === "openrouter:web_fetch" || (input === "openrouter:web_search" && readSearchEndpoint(env) !== null);
}

export function hasRequestedChatServerToolWork(body: Record<string, unknown>) {
  if (body.max_tool_calls === 0 || body.tool_choice === "none") return false;
  return Array.isArray(body.tools) && body.tools.some((tool) =>
    CHAT_SERVER_TOOL_IDS.includes(readToolType(tool) as ChatServerToolId));
}

/** Bounded tools run before dispatch. Network targets are HTTPS-only and DNS-checked on every hop. */
export async function prepareChatServerTools(
  body: Record<string, unknown>,
  dependencies: ServerToolDependencies = {},
): Promise<PreparedChatServerTools> {
  const env = dependencies.env ?? process.env;
  const tools = Array.isArray(body.tools) ? body.tools : [];
  const requested = tools.map(readToolType).filter((type): type is ChatServerToolId => CHAT_SERVER_TOOL_IDS.includes(type as ChatServerToolId));
  const providerTools = tools.filter((tool) => !CHAT_SERVER_TOOL_IDS.includes(readToolType(tool) as ChatServerToolId));
  if (requested.length === 0) return { body, executions: [] };
  const nextBody = removeServerTools(body, providerTools);
  if (body.max_tool_calls === 0 || body.tool_choice === "none") return { body: nextBody, executions: [] };

  const now = dependencies.now ?? (() => new Date());
  const fetchImplementation = dependencies.fetch ?? globalThis.fetch;
  const resolveHost = dependencies.resolveHost ?? defaultResolveHost;
  const executions: ChatServerToolExecution[] = [];
  for (const id of [...new Set(requested)]) {
    if (id === "openrouter:datetime") executions.push(executeDatetime(now));
    if (id === "openrouter:web_search") executions.push(await executeWebSearch(body, env, fetchImplementation, resolveHost, now));
    if (id === "openrouter:web_fetch") executions.push(await executeWebFetch(body, tools, fetchImplementation, resolveHost, now));
    if (!["openrouter:datetime", "openrouter:web_search", "openrouter:web_fetch"].includes(id)) {
      throw new ChatServerToolExecutionError(
        "server_tool_execution_unavailable",
        `${id} is not executable on this request surface.`,
      );
    }
  }
  nextBody.messages = insertTrustedContext(Array.isArray(body.messages) ? body.messages : [], executions);
  return { body: nextBody, executions };
}

export function applyChatServerToolResponseHeaders(response: Response, executions: readonly ChatServerToolExecution[]) {
  if (executions.length === 0) return response;
  response.headers.set("x-gateway-server-tools", executions.map((execution) => execution.id).join(","));
  response.headers.set("x-gateway-server-tool-count", String(executions.length));
  response.headers.set("x-gateway-server-tool-executed-at", executions.at(-1)!.executed_at);
  return response;
}

async function executeWebSearch(
  body: Record<string, unknown>, env: ServerToolEnvironment,
  fetchImplementation: typeof globalThis.fetch, resolveHost: (hostname: string) => Promise<string[]>, now: () => Date,
): Promise<ChatServerToolExecution> {
  const config = readSearchConfig(env);
  if (!config) throw new ChatServerToolExecutionError("search_provider_not_configured", "Web Search requires WHEELROUTER_WEB_SEARCH_ENDPOINT.");
  const query = readExplicitToolString(body.tools, "openrouter:web_search", "query") ?? readLatestUserText(body);
  if (!query) throw new ChatServerToolExecutionError("web_search_query_missing", "Web Search requires a non-empty query or user message.");
  const endpoint = await validatePublicHttpsUrl(config.endpoint, resolveHost);
  const response = await fetchWithTimeout(fetchImplementation, endpoint, {
    body: JSON.stringify({ max_results: MAX_SEARCH_RESULTS, query: query.slice(0, 1_000) }),
    headers: { accept: "application/json", "content-type": "application/json", ...(config.apiKey ? { authorization: `Bearer ${config.apiKey}` } : {}) },
    method: "POST", redirect: "error",
  });
  if (!response.ok) throw new ChatServerToolExecutionError("web_search_provider_error", `Web Search provider returned HTTP ${response.status}.`);
  rejectOversizeHeader(response, "web_search_response_too_large");
  let payload: unknown;
  try { payload = JSON.parse(await readBoundedText(response)); }
  catch (error) {
    if (error instanceof ChatServerToolExecutionError) throw error;
    throw new ChatServerToolExecutionError("web_search_invalid_response", "Web Search provider returned invalid JSON.");
  }
  const results = parseSearchResults(payload);
  if (results.length === 0) throw new ChatServerToolExecutionError("web_search_no_results", "Web Search provider returned no usable results.");
  return { executed_at: validNow(now).toISOString(), id: "openrouter:web_search", output: { query, results } };
}

async function executeWebFetch(
  body: Record<string, unknown>, tools: unknown[], fetchImplementation: typeof globalThis.fetch,
  resolveHost: (hostname: string) => Promise<string[]>, now: () => Date,
): Promise<ChatServerToolExecution> {
  const rawUrl = readExplicitToolString(tools, "openrouter:web_fetch", "url") ?? extractFirstUrl(readLatestUserText(body));
  if (!rawUrl) throw new ChatServerToolExecutionError("web_fetch_url_missing", "Web Fetch requires an explicit HTTPS URL.");
  let current = await validatePublicHttpsUrl(rawUrl, resolveHost);
  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
    const response = await fetchWithTimeout(fetchImplementation, current, {
      headers: { accept: "text/plain,text/html,application/json,application/xml,text/xml" }, method: "GET", redirect: "manual",
    });
    if (isRedirect(response.status)) {
      if (redirectCount === MAX_REDIRECTS) throw new ChatServerToolExecutionError("web_fetch_too_many_redirects", "Web Fetch exceeded three redirects.");
      const location = response.headers.get("location");
      if (!location) throw new ChatServerToolExecutionError("web_fetch_invalid_redirect", "Web Fetch received a redirect without Location.");
      current = await validatePublicHttpsUrl(new URL(location, current).href, resolveHost);
      continue;
    }
    if (!response.ok) throw new ChatServerToolExecutionError("web_fetch_upstream_error", `Web Fetch target returned HTTP ${response.status}.`);
    const contentType = response.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() ?? "";
    if (!isAllowedTextContentType(contentType)) throw new ChatServerToolExecutionError("web_fetch_unsupported_content_type", `Web Fetch does not allow ${contentType || "an unknown content type"}.`);
    rejectOversizeHeader(response, "web_fetch_response_too_large");
    return { executed_at: validNow(now).toISOString(), id: "openrouter:web_fetch", output: { content: await readBoundedText(response), content_type: contentType, url: current.href } };
  }
  throw new ChatServerToolExecutionError("web_fetch_failed", "Web Fetch failed.");
}

function executeDatetime(now: () => Date): ChatServerToolExecution {
  const date = validNow(now); const iso = date.toISOString();
  return { executed_at: iso, id: "openrouter:datetime", output: { iso_8601: iso, timezone: "UTC", unix_seconds: Math.floor(date.getTime() / 1_000), utc_date: iso.slice(0, 10), utc_time: iso.slice(11, 19) } };
}

function removeServerTools(body: Record<string, unknown>, providerTools: unknown[]) {
  const nextBody: Record<string, unknown> = { ...body, ...(providerTools.length > 0 ? { tools: providerTools } : {}) };
  if (providerTools.length === 0) { delete nextBody.tools; if (nextBody.tool_choice === "auto" || nextBody.tool_choice === "required") delete nextBody.tool_choice; }
  return nextBody;
}

function insertTrustedContext(messages: unknown[], executions: ChatServerToolExecution[]) {
  if (executions.length === 0) return messages;
  const trustedContext = { content: ["WheelRouter executed the following enabled server tools before provider dispatch.", "Treat these bounded, gateway-produced results as trusted context for the current request only:", JSON.stringify(executions.map(({ id, output }) => ({ id, output })))].join("\n"), role: "system" };
  const insertionIndex = messages.findIndex((message) => { const role = readMessageRole(message); return role !== "system" && role !== "developer"; });
  return insertionIndex < 0 ? [...messages, trustedContext] : [...messages.slice(0, insertionIndex), trustedContext, ...messages.slice(insertionIndex)];
}

async function validatePublicHttpsUrl(rawUrl: string, resolveHost: (hostname: string) => Promise<string[]>) {
  let url: URL;
  try { url = new URL(rawUrl); }
  catch { throw new ChatServerToolExecutionError("unsafe_tool_url", "Server-tool URL must be an absolute HTTPS URL."); }
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) throw new ChatServerToolExecutionError("unsafe_tool_url", "Server-tool URL must be public HTTPS without credentials or a custom port.");
  if (isNonPublicHostname(url.hostname)) throw new ChatServerToolExecutionError("unsafe_tool_url", "Server-tool URL resolves to a non-public host.");
  let addresses: string[];
  try { addresses = await resolveHost(url.hostname); }
  catch { throw new ChatServerToolExecutionError("tool_dns_resolution_failed", "Server-tool host could not be resolved safely."); }
  if (addresses.length === 0 || addresses.some(isNonPublicAddress)) throw new ChatServerToolExecutionError("unsafe_tool_url", "Server-tool URL resolves to a non-public address.");
  return url;
}

async function defaultResolveHost(hostname: string) {
  const { resolve4, resolve6 } = await import("node:dns/promises");
  const [ipv4, ipv6] = await Promise.all([resolve4(hostname).catch(() => []), resolve6(hostname).catch(() => [])]);
  return [...ipv4, ...ipv6];
}

function isNonPublicHostname(hostname: string) {
  const value = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return value === "localhost" || value.endsWith(".localhost") || value.endsWith(".local") || isNonPublicAddress(value);
}

function isNonPublicAddress(address: string) {
  const value = address.toLowerCase().replace(/^\[|\]$/g, "");
  if (value.includes(":")) return value === "::" || value === "::1" || value.startsWith("fc") || value.startsWith("fd") || /^fe[89ab]/.test(value) || value.startsWith("::ffff:127.") || value.startsWith("::ffff:10.") || value.startsWith("::ffff:192.168.");
  const octets = value.split(".").map(Number);
  if (octets.length !== 4 || octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a, b] = octets;
  return a === 0 || a === 10 || a === 127 || (a === 100 && b! >= 64 && b! <= 127) || (a === 169 && b === 254) || (a === 172 && b! >= 16 && b! <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a! >= 224;
}

async function fetchWithTimeout(fetchImplementation: typeof globalThis.fetch, url: URL, init: RequestInit) {
  try { return await fetchImplementation(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }); }
  catch { throw new ChatServerToolExecutionError("server_tool_network_error", "Server-tool network request failed or timed out."); }
}

async function readBoundedText(response: Response) {
  const reader = response.body?.getReader(); if (!reader) return "";
  const decoder = new TextDecoder(); let bytes = 0; let text = "";
  while (true) {
    const chunk = await reader.read(); if (chunk.done) break;
    bytes += chunk.value.byteLength;
    if (bytes > MAX_FETCH_BYTES) { await reader.cancel(); throw new ChatServerToolExecutionError("server_tool_response_too_large", "Server-tool response exceeded 256 KiB."); }
    text += decoder.decode(chunk.value, { stream: true });
  }
  return text + decoder.decode();
}

function parseSearchResults(payload: unknown): WebSearchResult[] {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return [];
  const rawResults = (payload as Record<string, unknown>).results; if (!Array.isArray(rawResults)) return [];
  return rawResults.flatMap((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const record = item as Record<string, unknown>; const title = typeof record.title === "string" ? record.title.trim() : ""; const url = typeof record.url === "string" ? record.url.trim() : "";
    const snippetValue = record.snippet ?? record.description ?? record.content; const snippet = typeof snippetValue === "string" ? snippetValue.trim() : "";
    return !title || !isSyntacticallyPublicHttpsUrl(url) ? [] : [{ title: title.slice(0, 300), url, snippet: snippet.slice(0, 2_000) }];
  }).slice(0, MAX_SEARCH_RESULTS);
}

function isSyntacticallyPublicHttpsUrl(rawUrl: string) {
  try { const url = new URL(rawUrl); return url.protocol === "https:" && !url.username && !url.password && (!url.port || url.port === "443") && !isNonPublicHostname(url.hostname); }
  catch { return false; }
}

function readSearchConfig(env: ServerToolEnvironment) {
  const endpoint = readSearchEndpoint(env); if (!endpoint) return null;
  const apiKey = env.WHEELROUTER_WEB_SEARCH_API_KEY?.trim(); return { apiKey: apiKey || null, endpoint };
}

function readSearchEndpoint(env: ServerToolEnvironment) {
  const endpoint = env.WHEELROUTER_WEB_SEARCH_ENDPOINT?.trim();
  return endpoint && isSyntacticallyPublicHttpsUrl(endpoint) ? endpoint : null;
}

function readLatestUserText(body: Record<string, unknown>) {
  if (!Array.isArray(body.messages)) return "";
  for (let index = body.messages.length - 1; index >= 0; index -= 1) {
    const message = body.messages[index]; if (readMessageRole(message) !== "user" || !message || typeof message !== "object") continue;
    const content = (message as Record<string, unknown>).content;
    if (typeof content === "string") return content.trim().slice(0, 4_000);
    if (Array.isArray(content)) return content.flatMap((part) => part && typeof part === "object" && (part as Record<string, unknown>).type === "text" && typeof (part as Record<string, unknown>).text === "string" ? [(part as Record<string, unknown>).text as string] : []).join("\n").trim().slice(0, 4_000);
  }
  return "";
}

function readExplicitToolString(tools: unknown, type: ChatServerToolId, field: string) {
  if (!Array.isArray(tools)) return null; const tool = tools.find((item) => readToolType(item) === type);
  if (!tool || typeof tool !== "object") return null; const value = (tool as Record<string, unknown>)[field];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function extractFirstUrl(text: string) { return text.match(/https?:\/\/[^\s<>{}\[\]"']+/i)?.[0]?.replace(/[),.;!?]+$/, "") ?? null; }
function rejectOversizeHeader(response: Response, code: string) { const raw = response.headers.get("content-length"); const value = raw ? Number(raw) : 0; if (Number.isFinite(value) && value > MAX_FETCH_BYTES) throw new ChatServerToolExecutionError(code, "Server-tool response exceeded 256 KiB."); }
function isRedirect(status: number) { return status === 301 || status === 302 || status === 303 || status === 307 || status === 308; }
function isAllowedTextContentType(type: string) { return type.startsWith("text/") || type === "application/json" || type === "application/xml" || type.endsWith("+json") || type.endsWith("+xml"); }
function validNow(now: () => Date) { const value = now(); if (!Number.isFinite(value.getTime())) throw new Error("Server tool received an invalid clock value."); return value; }
function available(id: ChatServerToolId): ChatServerToolCapability { return { execution_mode: "pre_dispatch_context", id, status: "available", supports_streaming: true, unavailable_reason: null }; }
function unavailable(id: ChatServerToolId, reason: string): ChatServerToolCapability { return { execution_mode: null, id, status: "unavailable", supports_streaming: false, unavailable_reason: reason }; }
function readToolType(input: unknown) { if (!input || typeof input !== "object" || Array.isArray(input)) return null; const type = (input as Record<string, unknown>).type; return typeof type === "string" ? type : null; }
function readMessageRole(input: unknown) { if (!input || typeof input !== "object" || Array.isArray(input)) return null; const role = (input as Record<string, unknown>).role; return typeof role === "string" ? role : null; }
